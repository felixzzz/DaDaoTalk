import type { DetectedLanguage, TranslationDirection } from "@/db/schema";
import type { GlossaryItemForPrompt } from "@/lib/ai/types";

export const GROQ_TRANSCRIPTIONS_URL =
  "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";
export const DEFAULT_GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";
export const GROQ_WHISPER_MODELS = [
  "whisper-large-v3-turbo",
  "whisper-large-v3",
] as const;

const TRANSCRIBE_TIMEOUT_MS = 25_000;
const TEST_TIMEOUT_MS = 15_000;
const DEFAULT_NO_SPEECH_PROB_THRESHOLD = 0.85;

export interface GroqWhisperSttInput {
  audioBase64: string;
  mimeType?: string;
  direction: TranslationDirection;
  glossary: GlossaryItemForPrompt[];
}

export interface GroqWhisperSttResult {
  isSpeech: boolean;
  text: string;
  languageCode: string;
  detectedLang: DetectedLanguage;
}

export interface GroqWhisperConnectionResult {
  ok: boolean;
  provider: "groq_whisper";
  model: string;
  message: string;
}

interface GroqVerboseSegment {
  no_speech_prob?: number;
}

interface GroqVerboseResponse {
  text?: string;
  language?: string;
  segments?: GroqVerboseSegment[];
}

function mimeTypeToFilename(mimeType?: string): string {
  const lower = (mimeType ?? "").toLowerCase().split(";")[0].trim();
  if (lower === "audio/webm") return "chunk.webm";
  if (lower === "audio/mpeg" || lower === "audio/mp3") return "chunk.mp3";
  if (lower === "audio/ogg" || lower === "audio/opus") return "chunk.ogg";
  if (lower === "audio/mp4" || lower === "audio/m4a" || lower === "audio/aac") {
    return "chunk.m4a";
  }
  if (lower === "audio/flac") return "chunk.flac";
  return "chunk.wav";
}

export function buildGroqGlossaryPrompt(
  glossary: GlossaryItemForPrompt[],
  maxChars = 420,
  direction?: TranslationDirection
): string {
  if (direction === "auto") {
    return "";
  }

  const seen = new Set<string>();
  const terms: string[] = [];
  let totalChars = 0;

  const tryAdd = (raw: string) => {
    const clean = raw.trim().replace(/\s+/g, " ");
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;

    const sep = terms.length > 0 ? ", " : "";
    if (totalChars + sep.length + clean.length > maxChars) return;

    seen.add(key);
    terms.push(clean);
    totalChars += sep.length + clean.length;
  };

  for (const item of glossary) {
    if (direction !== "zh-to-id") {
      tryAdd(item.termId);
    }
    if (direction !== "id-to-zh") {
      tryAdd(item.termZhTw);
    }
    if (totalChars >= maxChars) break;
  }

  return terms.join(", ");
}

export function mapDirectionToGroqLanguage(
  direction: TranslationDirection
): string | undefined {
  if (direction === "id-to-zh") return "id";
  if (direction === "zh-to-id") return "zh";
  return undefined;
}

export function mapGroqLanguageCode(lang?: string): DetectedLanguage {
  const normalized = (lang ?? "").trim().toLowerCase();
  if (
    normalized === "zh" ||
    normalized.startsWith("zh-") ||
    normalized.startsWith("zh_") ||
    normalized === "chinese" ||
    normalized === "mandarin" ||
    normalized === "yue" ||
    normalized === "cmn"
  ) {
    return "zh-TW";
  }
  return "id";
}

export function isLikelyWhisperHallucination(
  text: string,
  segments?: Array<{ no_speech_prob?: number }>
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;

  const hasWordContent = /[\p{L}\p{N}]/u.test(trimmed);
  if (!hasWordContent) return true;

  if (Array.isArray(segments) && segments.length > 0) {
    const allNoSpeech = segments.every(
      (seg) =>
        typeof seg?.no_speech_prob === "number" &&
        seg.no_speech_prob >= DEFAULT_NO_SPEECH_PROB_THRESHOLD
    );
    if (allNoSpeech) return true;
  }

  return false;
}

export class GroqWhisperSttProvider {
  readonly model: string;
  private readonly apiKey: string;

  constructor(options?: { apiKey?: string; model?: string }) {
    this.apiKey = (options?.apiKey ?? process.env.GROQ_API_KEY ?? "").trim();
    this.model =
      (options?.model ?? process.env.GROQ_WHISPER_MODEL ?? "").trim() ||
      DEFAULT_GROQ_WHISPER_MODEL;
  }

  private requireApiKey(): string {
    if (!this.apiKey) {
      throw new Error(
        "Groq API Key belum dikonfigurasi. Silakan masukkan API Key di halaman Pengaturan."
      );
    }
    return this.apiKey;
  }

  async transcribe(
    input: GroqWhisperSttInput
  ): Promise<GroqWhisperSttResult> {
    const apiKey = this.requireApiKey();
    const contentType = input.mimeType || "audio/wav";
    const bytes = Buffer.from(input.audioBase64, "base64");
    const file = new File([bytes], mimeTypeToFilename(contentType), {
      type: contentType,
    });

    const formData = new FormData();
    formData.append("file", file);
    formData.append("model", this.model);
    formData.append("response_format", "verbose_json");
    formData.append("temperature", "0");

    const langHint = mapDirectionToGroqLanguage(input.direction);
    if (langHint) {
      formData.append("language", langHint);
    }

    const glossaryPrompt = buildGroqGlossaryPrompt(
      input.glossary,
      420,
      input.direction
    );
    if (glossaryPrompt) {
      formData.append("prompt", glossaryPrompt);
    }

    const res = await fetch(GROQ_TRANSCRIPTIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
      signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(
        `Groq Whisper error (${res.status}): ${errBody.slice(0, 240) || res.statusText}`
      );
    }

    const data = (await res.json()) as GroqVerboseResponse;
    const rawText = typeof data.text === "string" ? data.text.trim() : "";
    const isHallucination = isLikelyWhisperHallucination(
      rawText,
      data.segments
    );

    if (isHallucination) {
      return {
        isSpeech: false,
        text: "",
        languageCode: data.language || langHint || "id",
        detectedLang: mapGroqLanguageCode(data.language || langHint),
      };
    }

    const languageCode = data.language || langHint || "id";
    return {
      isSpeech: true,
      text: rawText,
      languageCode,
      detectedLang: mapGroqLanguageCode(languageCode),
    };
  }

  async testConnection(): Promise<GroqWhisperConnectionResult> {
    if (!this.apiKey) {
      return {
        ok: false,
        provider: "groq_whisper",
        model: this.model,
        message: "Groq API Key belum diisi.",
      };
    }

    try {
      const res = await fetch(GROQ_MODELS_URL, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
        },
        signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        return {
          ok: false,
          provider: "groq_whisper",
          model: this.model,
          message: `Gagal terhubung ke Groq (${res.status}): ${errBody.slice(0, 160) || res.statusText}`,
        };
      }

      return {
        ok: true,
        provider: "groq_whisper",
        model: this.model,
        message: `Koneksi Groq Whisper (${this.model}) berhasil!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: "groq_whisper",
        model: this.model,
        message: `Gagal terhubung ke Groq: ${msg}`,
      };
    }
  }
}
