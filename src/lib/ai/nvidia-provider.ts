import {
  normalizeMinutesResult,
  normalizeTranscribeResult,
} from "./gemini-provider";
import {
  OpenAICompatHttpError,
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
    temperature: number,
    jsonMode = false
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
      jsonMode,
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

    const hasAudio = Boolean(
      input.audioBase64 &&
        !input.manualText?.trim() &&
        !input.sttTranscript?.trim()
    );
    let content: unknown = prompt;

    if (hasAudio && input.audioBase64) {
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

    let raw: string;
    try {
      raw = await this.requestChatCompletion(
        [{ role: "user", content }],
        0.2,
        true
      );
    } catch (err) {
      if (
        hasAudio &&
        err instanceof OpenAICompatHttpError &&
        (err.status === 400 || err.status === 422)
      ) {
        throw new Error(
          `Model NVIDIA "${this.model}" kemungkinan tidak mendukung input audio secara langsung (HTTP ${err.status}). Pilih model NVIDIA yang mendukung audio/speech di Pengaturan, gunakan Google Gemini/OpenRouter, atau gunakan input teks manual. Detail: ${err.message}`
        );
      }
      throw err;
    }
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
