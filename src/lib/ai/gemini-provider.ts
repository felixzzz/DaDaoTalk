import { GoogleGenAI } from "@google/genai";
import type { ActionItem, BilingualItem, DetectedLanguage } from "@/db/schema";
import {
  buildMinutesPrompt,
  buildTranscribeTranslatePrompt,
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

export function normalizeTranscribeResult(
  raw: Partial<TranscribeTranslateResult>
): TranscribeTranslateResult {
  const isSpeech = Boolean(raw.isSpeech);
  const textId = typeof raw.textId === "string" ? raw.textId.trim() : "";
  const textZhTw = typeof raw.textZhTw === "string" ? raw.textZhTw.trim() : "";
  const sourceText =
    typeof raw.sourceText === "string" ? raw.sourceText.trim() : textId || textZhTw;
  const pinyin = typeof raw.pinyin === "string" ? raw.pinyin.trim() : "";

  if (!isSpeech || (!textId && !textZhTw)) {
    return {
      isSpeech: false,
      detectedLang: normalizeDetectedLang(raw.detectedLang),
      sourceText: "",
      textId: "",
      textZhTw: "",
      pinyin: "",
    };
  }

  return {
    isSpeech: true,
    detectedLang: normalizeDetectedLang(raw.detectedLang),
    sourceText,
    textId,
    textZhTw,
    pinyin,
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

  async transcribeAndTranslate(
    input: TranscribeTranslateInput
  ): Promise<TranscribeTranslateResult> {
    const ai = this.createClient();
    const prompt = buildTranscribeTranslatePrompt({
      manualText: input.manualText,
      direction: input.direction,
      mode: input.mode,
      contextNotes: input.contextNotes,
      glossary: input.glossary,
      recentSegments: input.recentSegments,
    });

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (input.audioBase64 && !input.manualText?.trim()) {
      parts.push({
        inlineData: {
          data: input.audioBase64,
          mimeType: input.mimeType || "audio/wav",
        },
      });
    }
    parts.push({ text: prompt });

    const response = await ai.models.generateContent({
      model: this.model,
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });

    const text = response.text ?? "";
    const parsed = parseJsonFromLLM<Partial<TranscribeTranslateResult>>(text);
    return normalizeTranscribeResult(parsed);
  }

  async generateMinutes(
    input: GenerateMinutesInput
  ): Promise<BilingualMinutesResult> {
    const ai = this.createClient();
    const prompt = buildMinutesPrompt(input);

    const response = await ai.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.3,
      },
    });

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
      const response = await ai.models.generateContent({
        model: this.model,
        contents: 'Balas dengan JSON valid: {"ok": true}',
        config: {
          responseMimeType: "application/json",
          temperature: 0,
        },
      });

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
