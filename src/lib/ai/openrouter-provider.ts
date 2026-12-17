import {
  normalizeMinutesResult,
  normalizeTranscribeResult,
} from "./gemini-provider";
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

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";

interface OpenRouterContentPart {
  type: string;
  text?: string;
}

interface OpenRouterResponse {
  choices?: Array<{
    message?: {
      content?: string | OpenRouterContentPart[];
    };
  }>;
  error?: {
    message?: string;
  };
}

function detectAudioFormat(mimeType?: string): string {
  if (!mimeType) return "wav";
  const lower = mimeType.toLowerCase();
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mp3") || lower.includes("mpeg")) return "mp3";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("webm")) return "webm";
  if (lower.includes("flac")) return "flac";
  if (lower.includes("m4a") || lower.includes("mp4")) return "m4a";
  return "wav";
}

function extractMessageText(data: OpenRouterResponse): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("\n");
  }
  return "";
}

export class OpenRouterProvider implements AIProvider {
  readonly name = "openrouter" as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(options: { apiKey: string; model: string }) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim() || "google/gemini-2.5-flash";
  }

  private async requestChatCompletion(
    messages: Array<{ role: string; content: unknown }>,
    temperature: number
  ): Promise<string> {
    if (!this.apiKey) {
      throw new Error(
        "OpenRouter API Key belum dikonfigurasi. Silakan masukkan API Key di halaman Pengaturan."
      );
    }

    const referer =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    const response = await fetch(OPENROUTER_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": referer,
        "X-Title": "DaDaoTalk",
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as OpenRouterResponse;

    if (!response.ok) {
      const detail =
        data.error?.message || `HTTP ${response.status} ${response.statusText}`;
      throw new Error(`OpenRouter error: ${detail}`);
    }

    const text = extractMessageText(data).trim();
    if (!text) {
      throw new Error("OpenRouter mengembalikan respons kosong.");
    }
    return text;
  }

  async transcribeAndTranslate(
    input: TranscribeTranslateInput
  ): Promise<TranscribeTranslateResult> {
    const prompt = buildTranscribeTranslatePrompt({
      manualText: input.manualText,
      direction: input.direction,
      mode: input.mode,
      contextNotes: input.contextNotes,
      glossary: input.glossary,
      recentSegments: input.recentSegments,
    });

    let content: unknown = prompt;

    if (input.audioBase64 && !input.manualText?.trim()) {
      const format = detectAudioFormat(input.mimeType);
      content = [
        {
          type: "input_audio",
          input_audio: {
            data: input.audioBase64,
            format,
          },
        },
        {
          type: "text",
          text: prompt,
        },
      ];
    }

    const raw = await this.requestChatCompletion(
      [{ role: "user", content }],
      0.2
    );
    const parsed = parseJsonFromLLM<Partial<TranscribeTranslateResult>>(raw);
    return normalizeTranscribeResult(parsed);
  }

  async generateMinutes(
    input: GenerateMinutesInput
  ): Promise<BilingualMinutesResult> {
    const prompt = buildMinutesPrompt(input);
    const raw = await this.requestChatCompletion(
      [{ role: "user", content: prompt }],
      0.3
    );
    const parsed = parseJsonFromLLM<Partial<BilingualMinutesResult>>(raw);
    return normalizeMinutesResult(parsed);
  }

  async testConnection(): Promise<ConnectionTestResult> {
    if (!this.apiKey) {
      return {
        ok: false,
        provider: this.name,
        model: this.model,
        message: "OpenRouter API Key belum diisi.",
      };
    }

    try {
      const raw = await this.requestChatCompletion(
        [
          {
            role: "user",
            content: 'Balas dengan JSON valid: {"ok": true}',
          },
        ],
        0
      );

      if (!raw) {
        return {
          ok: false,
          provider: this.name,
          model: this.model,
          message: "OpenRouter mengembalikan respons kosong.",
        };
      }

      return {
        ok: true,
        provider: this.name,
        model: this.model,
        message: `Koneksi OpenRouter (${this.model}) berhasil!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: this.name,
        model: this.model,
        message: `Gagal terhubung ke OpenRouter: ${msg}`,
      };
    }
  }
}
