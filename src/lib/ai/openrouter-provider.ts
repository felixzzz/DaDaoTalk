import {
  normalizeMinutesResult,
  normalizeTranscribeResult,
} from "./gemini-provider";
import {
  detectAudioFormat,
  requestOpenAICompatChatCompletion,
} from "./openai-compat";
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
    temperature: number,
    jsonMode = false
  ): Promise<string> {
    if (!this.apiKey) {
      throw new Error(
        "OpenRouter API Key belum dikonfigurasi. Silakan masukkan API Key di halaman Pengaturan."
      );
    }

    const referer =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    return requestOpenAICompatChatCompletion({
      url: OPENROUTER_API_URL,
      providerLabel: "OpenRouter",
      apiKey: this.apiKey,
      model: this.model,
      messages,
      temperature,
      jsonMode,
      extraHeaders: {
        "HTTP-Referer": referer,
        "X-Title": "DaDaoTalk",
      },
    });
  }

  async transcribeAndTranslate(
    input: TranscribeTranslateInput
  ): Promise<TranscribeTranslateResult> {
    const prompt = buildTranscribeTranslatePrompt({
      manualText: input.manualText,
      sttTranscript: input.sttTranscript,
      sttDetectedLang: input.sttDetectedLang,
      sttSpeakerHint: input.sttSpeakerHint,
      direction: input.direction,
      mode: input.mode,
      contextNotes: input.contextNotes,
      glossary: input.glossary,
      recentSegments: input.recentSegments,
      includePinyin: input.includePinyin,
      audioChannel: input.audioChannel,
      knownSpeakers: input.knownSpeakers,
      pinnedSpeaker: input.pinnedSpeaker,
    });

    let content: unknown = prompt;

    if (
      input.audioBase64 &&
      !input.manualText?.trim() &&
      !input.sttTranscript?.trim()
    ) {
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
      0.2,
      true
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
      0.3,
      true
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
