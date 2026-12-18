import { GoogleGenAI } from "@google/genai";
import type { ActionItem, BilingualItem, DetectedLanguage } from "@/db/schema";
import {
  buildMinutesPrompt,
  buildTranscribeSystemInstruction,
  buildTranscribeUserPrompt,
  parseJsonFromLLM,
} from "./prompts";
import type {
  AIProvider,
  BilingualMinutesResult,
  ConnectionTestResult,
  GenerateMinutesInput,
  TranscribeTranslateInput,
  TranscribeTranslateResult,
} from "./types";

function normalizeDetectedLang(val: unknown): DetectedLanguage {
  if (val === "id" || val === "zh-TW" || val === "mixed") {
    return val;
  }
  if (typeof val === "string") {
    const lower = val.toLowerCase();
    if (lower.startsWith("zh")) return "zh-TW";
    if (lower === "mixed" || lower.includes("mix")) return "mixed";
  }
  return "id";
}

export function supportsZeroThinking(model: string): boolean {
  // Gemini 2.5 Flash & Flash-Lite support thinkingBudget: 0 for low-latency streaming;
  // 2.5 Pro requires thinking and rejects budget 0.
  return /gemini-2\.5-flash/i.test(model);
}

export function normalizeTranscribeResult(
  raw: Partial<TranscribeTranslateResult>
): TranscribeTranslateResult {
  const isSpeech = Boolean(raw.isSpeech);
  const textId = typeof raw.textId === "string" ? raw.textId.trim() : "";
  const textZhTw = typeof raw.textZhTw === "string" ? raw.textZhTw.trim() : "";
  const sourceText =
    typeof raw.sourceText === "string" ? raw.sourceText.trim() : textId || textZhTw;
  const pinyin = typeof raw.pinyin === "string" ? raw.pinyin.trim() : "";
  const speakerId =
    typeof raw.speakerId === "string" && raw.speakerId.trim()
      ? raw.speakerId.trim()
      : "spk_1";
  const speakerLabel =
    typeof raw.speakerLabel === "string" && raw.speakerLabel.trim()
      ? raw.speakerLabel.trim()
      : "Pembicara 1";
  const speakerVoiceHint =
    typeof raw.speakerVoiceHint === "string" ? raw.speakerVoiceHint.trim() : "";

  if (!isSpeech || (!textId && !textZhTw)) {
    return {
      isSpeech: false,
      detectedLang: normalizeDetectedLang(raw.detectedLang),
      sourceText: "",
      textId: "",
      textZhTw: "",
      pinyin: "",
      speakerId,
      speakerLabel,
      speakerVoiceHint,
    };
  }

  return {
    isSpeech: true,
    detectedLang: normalizeDetectedLang(raw.detectedLang),
    sourceText,
    textId,
    textZhTw,
    pinyin,
    speakerId,
    speakerLabel,
    speakerVoiceHint,
  };
}

export function normalizeMinutesResult(
  raw: Partial<BilingualMinutesResult>
): BilingualMinutesResult {
  const keyPoints: BilingualItem[] = Array.isArray(raw.keyPoints)
    ? raw.keyPoints
        .filter((item): item is BilingualItem => Boolean(item && typeof item === "object"))
        .map((item) => ({
          id: typeof item.id === "string" ? item.id.trim() : "",
          zhTw: typeof item.zhTw === "string" ? item.zhTw.trim() : "",
        }))
        .filter((item) => item.id || item.zhTw)
    : [];

  const decisions: BilingualItem[] = Array.isArray(raw.decisions)
    ? raw.decisions
        .filter((item): item is BilingualItem => Boolean(item && typeof item === "object"))
        .map((item) => ({
          id: typeof item.id === "string" ? item.id.trim() : "",
          zhTw: typeof item.zhTw === "string" ? item.zhTw.trim() : "",
        }))
        .filter((item) => item.id || item.zhTw)
    : [];

  const actionItems: ActionItem[] = Array.isArray(raw.actionItems)
    ? raw.actionItems
        .filter((item): item is ActionItem => Boolean(item && typeof item === "object"))
        .map((item) => ({
          taskId: typeof item.taskId === "string" ? item.taskId.trim() : "",
          taskZhTw: typeof item.taskZhTw === "string" ? item.taskZhTw.trim() : "",
          pic: typeof item.pic === "string" && item.pic.trim() ? item.pic.trim() : "-",
          deadline:
            typeof item.deadline === "string" && item.deadline.trim()
              ? item.deadline.trim()
              : "-",
        }))
        .filter((item) => item.taskId || item.taskZhTw)
    : [];

  return {
    summaryId: typeof raw.summaryId === "string" ? raw.summaryId.trim() : "",
    summaryZhTw: typeof raw.summaryZhTw === "string" ? raw.summaryZhTw.trim() : "",
    keyPoints,
    decisions,
    actionItems,
  };
}

const GEMINI_TIMEOUT_MS = 30_000;
const GEMINI_MAX_RETRIES = 2;
const GEMINI_BASE_DELAY_MS = 600;
const GEMINI_TRANSIENT_STATUSES = new Set([429, 500, 503]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientGeminiError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { status?: unknown; code?: unknown; message?: unknown };
  if (
    typeof record.status === "number" &&
    GEMINI_TRANSIENT_STATUSES.has(record.status)
  ) {
    return true;
  }
  if (
    typeof record.code === "number" &&
    GEMINI_TRANSIENT_STATUSES.has(record.code)
  ) {
    return true;
  }
  const message =
    err instanceof Error
      ? err.message
      : typeof record.message === "string"
        ? record.message
        : "";
  return /\b(429|500|503)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(
    message
  );
}

async function withTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(
        new Error(
          `Permintaan Google Gemini timeout setelah ${Math.round(timeoutMs / 1000)} detik.`
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([task(controller.signal), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export class GeminiProvider implements AIProvider {
  readonly name = "gemini" as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(options: { apiKey: string; model: string }) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim() || "gemini-2.5-flash";
  }

  private createClient(): GoogleGenAI {
    if (!this.apiKey) {
      throw new Error(
        "Gemini API Key belum dikonfigurasi. Silakan masukkan API Key di halaman Pengaturan."
      );
    }
    return new GoogleGenAI({ apiKey: this.apiKey });
  }

  private async runWithRetry<T>(
    task: (signal: AbortSignal) => Promise<T>,
    options?: {
      timeoutMs?: number;
      maxRetries?: number;
      baseDelayMs?: number;
    }
  ): Promise<T> {
    const timeoutMs = options?.timeoutMs ?? GEMINI_TIMEOUT_MS;
    const maxRetries = Math.max(0, options?.maxRetries ?? GEMINI_MAX_RETRIES);
    const baseDelayMs = Math.max(0, options?.baseDelayMs ?? GEMINI_BASE_DELAY_MS);

    let attempt = 0;
    while (true) {
      try {
        return await withTimeout(task, timeoutMs);
      } catch (err) {
        if (attempt < maxRetries && isTransientGeminiError(err)) {
          attempt += 1;
          await sleep(baseDelayMs * Math.pow(2, attempt - 1));
          continue;
        }
        throw err;
      }
    }
  }

  async transcribeAndTranslate(
    input: TranscribeTranslateInput
  ): Promise<TranscribeTranslateResult> {
    const ai = this.createClient();
    const systemInstruction = buildTranscribeSystemInstruction(input.glossary);
    const userPrompt = buildTranscribeUserPrompt({
      manualText: input.manualText,
      sttTranscript: input.sttTranscript,
      sttDetectedLang: input.sttDetectedLang,
      sttSpeakerHint: input.sttSpeakerHint,
      direction: input.direction,
      mode: input.mode,
      contextNotes: input.contextNotes,
      recentSegments: input.recentSegments,
      includePinyin: input.includePinyin,
      audioChannel: input.audioChannel,
      knownSpeakers: input.knownSpeakers,
      pinnedSpeaker: input.pinnedSpeaker,
    });

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (
      input.audioBase64 &&
      !input.manualText?.trim() &&
      !input.sttTranscript?.trim()
    ) {
      parts.push({
        inlineData: {
          data: input.audioBase64,
          mimeType: input.mimeType || "audio/wav",
        },
      });
    }
    parts.push({ text: userPrompt });

    const response = await this.runWithRetry((signal) =>
      ai.models.generateContent({
        model: this.model,
        contents: [{ role: "user", parts }],
        config: {
          abortSignal: signal,
          systemInstruction,
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: input.maxOutputTokens ?? 600,
          ...(supportsZeroThinking(this.model)
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
        },
      })
    );

    const text = response.text ?? "";
    const parsed = parseJsonFromLLM<Partial<TranscribeTranslateResult>>(text);
    return normalizeTranscribeResult(parsed);
  }

  async generateMinutes(
    input: GenerateMinutesInput
  ): Promise<BilingualMinutesResult> {
    const ai = this.createClient();
    const prompt = buildMinutesPrompt(input);

    const response = await this.runWithRetry((signal) =>
      ai.models.generateContent({
        model: this.model,
        contents: prompt,
        config: {
          abortSignal: signal,
          responseMimeType: "application/json",
          temperature: 0.3,
        },
      })
    );

    const text = response.text ?? "";
    const parsed = parseJsonFromLLM<Partial<BilingualMinutesResult>>(text);
    return normalizeMinutesResult(parsed);
  }

  async testConnection(): Promise<ConnectionTestResult> {
    if (!this.apiKey) {
      return {
        ok: false,
        provider: this.name,
        model: this.model,
        message: "Gemini API Key belum diisi.",
      };
    }

    try {
      const ai = this.createClient();
      const response = await this.runWithRetry((signal) =>
        ai.models.generateContent({
          model: this.model,
          contents: 'Balas dengan JSON valid: {"ok": true}',
          config: {
            abortSignal: signal,
            responseMimeType: "application/json",
            temperature: 0,
          },
        })
      );

      const text = (response.text ?? "").trim();
      if (!text) {
        return {
          ok: false,
          provider: this.name,
          model: this.model,
          message: "Gemini mengembalikan respons kosong.",
        };
      }

      return {
        ok: true,
        provider: this.name,
        model: this.model,
        message: `Koneksi Google Gemini (${this.model}) berhasil!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: this.name,
        model: this.model,
        message: `Gagal terhubung ke Gemini: ${msg}`,
      };
    }
  }
}
