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

const NVIDIA_API_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

export class NvidiaProvider implements AIProvider {
  readonly name = "nvidia" as const;
  readonly model: string;
  private readonly apiKey: string;

  constructor(options: { apiKey: string; model: string }) {
    this.apiKey = options.apiKey.trim();
    this.model = options.model.trim() || DEFAULT_NVIDIA_MODEL;
  }

  private async requestChatCompletion(
    messages: Array<{ role: string; content: unknown }>,
    temperature: number
  ): Promise<string> {
    if (!this.apiKey) {
      throw new Error(
        "NVIDIA API Key belum dikonfigurasi. Silakan masukkan API Key di halaman Pengaturan."
      );
    }

    return requestOpenAICompatChatCompletion({
      url: NVIDIA_API_URL,
      providerLabel: "NVIDIA NIM",
      apiKey: this.apiKey,
      model: this.model,
      messages,
      temperature,
    });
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
        message: "NVIDIA API Key belum diisi.",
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
          message: "NVIDIA NIM mengembalikan respons kosong.",
        };
      }

      return {
        ok: true,
        provider: this.name,
        model: this.model,
        message: `Koneksi NVIDIA NIM (${this.model}) berhasil!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: this.name,
        model: this.model,
        message: `Gagal terhubung ke NVIDIA NIM: ${msg}`,
      };
    }
  }
}
