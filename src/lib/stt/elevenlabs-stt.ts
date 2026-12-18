import { ElevenLabsClient } from "@elevenlabs/elevenlabs-js";
import type { DetectedLanguage, TranslationDirection } from "@/db/schema";
import type { GlossaryItemForPrompt } from "@/lib/ai/types";

export const DEFAULT_ELEVENLABS_STT_MODEL = "scribe_v3";
export const ELEVENLABS_STT_PRESETS = ["scribe_v3", "scribe_v2"] as const;
export const MAX_REALTIME_KEYTERMS_TOTAL_CHARS = 950;

const MAX_KEYTERMS = 100;
const MAX_KEYTERM_CHARS = 50;
const MAX_KEYTERM_WORDS = 5;
const UNSUPPORTED_KEYTERM_CHARS_RE = /[<>\{\}\[\]\\]/;
const STT_TIMEOUT_SECONDS = 25;
const TEST_TIMEOUT_SECONDS = 15;

export interface ElevenLabsSttWord {
  text: string;
  start?: number;
  end?: number;
  type: string;
  speakerId?: string;
}

export interface ElevenLabsSttInput {
  audioBase64: string;
  mimeType?: string;
  direction: TranslationDirection;
  glossary: GlossaryItemForPrompt[];
  diarize?: boolean;
  useKeyterms?: boolean;
}

export interface ElevenLabsSttResult {
  isSpeech: boolean;
  text: string;
  languageCode: string;
  languageProbability: number;
  detectedLang: DetectedLanguage;
  speakerId?: string;
  words: ElevenLabsSttWord[];
}

export interface ElevenLabsSttConnectionResult {
  ok: boolean;
  provider: "elevenlabs";
  model: string;
  message: string;
}

export function buildElevenLabsKeyterms(
  glossary: GlossaryItemForPrompt[],
  options?: { maxTerms?: number; maxTotalChars?: number }
): string[] {
  const maxTerms = options?.maxTerms ?? MAX_KEYTERMS;
  const maxTotalChars = options?.maxTotalChars;
  const seen = new Set<string>();
  const keyterms: string[] = [];
  let totalChars = 0;

  const tryAdd = (rawTerm: string) => {
    if (keyterms.length >= maxTerms) return;
    const term = rawTerm.trim().replace(/\s+/g, " ");
    if (!term) return;
    if (term.length > MAX_KEYTERM_CHARS) return;
    if (UNSUPPORTED_KEYTERM_CHARS_RE.test(term)) return;
    if (term.split(/\s+/).length > MAX_KEYTERM_WORDS) return;

    const dedupeKey = term.toLowerCase();
    if (seen.has(dedupeKey)) return;

    const addedChars = term.length + (keyterms.length > 0 ? 1 : 0);
    if (maxTotalChars !== undefined && totalChars + addedChars > maxTotalChars) {
      return;
    }

    seen.add(dedupeKey);
    keyterms.push(term);
    totalChars += addedChars;
  };

  for (const item of glossary) {
    tryAdd(item.termId);
    tryAdd(item.termZhTw);
    if (keyterms.length >= maxTerms) break;
  }

  return keyterms;
}

export function mapDirectionToLanguageHint(direction: TranslationDirection): {
  languageCode?: string;
  secondaryLanguageCodes?: string[];
} {
  if (direction === "id-to-zh") {
    return { languageCode: "ind", secondaryLanguageCodes: ["zho", "eng"] };
  }
  if (direction === "zh-to-id") {
    return { languageCode: "zho", secondaryLanguageCodes: ["ind", "eng"] };
  }
  return {};
}

export function mapElevenLabsLanguageCode(code?: string): DetectedLanguage {
  const normalized = (code ?? "").trim().toLowerCase();
  if (
    normalized.startsWith("zh") ||
    normalized === "zho" ||
    normalized === "cmn" ||
    normalized === "yue"
  ) {
    return "zh-TW";
  }
  return "id";
}

export function hasSpokenWords(
  text: string,
  words?: Array<{ type?: string; text?: string }>
): boolean {
  if (words && words.length > 0) {
    return words.some(
      (w) =>
        w.type === "word" &&
        typeof w.text === "string" &&
        w.text.trim().length > 0
    );
  }
  return text.trim().length > 0;
}

export function extractDominantSpeakerId(
  words?: Array<{ type?: string; speakerId?: string | null }>
): string | undefined {
  if (!words || words.length === 0) return undefined;
  const counts = new Map<string, number>();

  for (const w of words) {
    if (w.type !== "word") continue;
    const id = typeof w.speakerId === "string" ? w.speakerId.trim() : "";
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  let bestId: string | undefined;
  let bestCount = 0;
  for (const [id, count] of counts.entries()) {
    if (count > bestCount) {
      bestId = id;
      bestCount = count;
    }
  }
  return bestId;
}

export function mimeTypeToFilename(mimeType?: string): string {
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

export class ElevenLabsSttProvider {
  readonly model: string;
  private readonly apiKey: string;
  private readonly injectedClient?: ElevenLabsClient;

  constructor(options?: {
    apiKey?: string;
    model?: string;
    client?: ElevenLabsClient;
  }) {
    this.apiKey = (options?.apiKey ?? "").trim();
    this.model = (options?.model ?? "").trim() || DEFAULT_ELEVENLABS_STT_MODEL;
    this.injectedClient = options?.client;
  }

  private createClient(): ElevenLabsClient {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    if (this.apiKey) {
      return new ElevenLabsClient({ apiKey: this.apiKey });
    }
    if (process.env.ELEVENLABS_API_KEY?.trim()) {
      return new ElevenLabsClient();
    }
    throw new Error(
      "ElevenLabs API Key belum dikonfigurasi. Silakan isi di Pengaturan atau .env.local."
    );
  }

  async transcribe(input: ElevenLabsSttInput): Promise<ElevenLabsSttResult> {
    const client = this.createClient();
    const bytes = Buffer.from(input.audioBase64, "base64");
    const contentType = input.mimeType || "audio/wav";
    const file = new File([bytes], mimeTypeToFilename(contentType), {
      type: contentType,
    });

    const keyterms =
      input.useKeyterms === false
        ? []
        : buildElevenLabsKeyterms(input.glossary);
    const langHint = mapDirectionToLanguageHint(input.direction);

    const response = await client.speechToText.convert(
      {
        file,
        modelId: this.model,
        timestampsGranularity: "word",
        diarize: input.diarize ?? true,
        tagAudioEvents: false,
        noVerbatim: true,
        ...(keyterms.length > 0 ? { keyterms } : {}),
        ...(langHint.languageCode ? { languageCode: langHint.languageCode } : {}),
        ...(this.model === "scribe_v3" &&
        langHint.secondaryLanguageCodes &&
        langHint.secondaryLanguageCodes.length > 0
          ? { secondaryLanguageCodes: langHint.secondaryLanguageCodes }
          : {}),
      },
      { timeoutInSeconds: STT_TIMEOUT_SECONDS }
    );

    if (!response || typeof response !== "object" || !("text" in response)) {
      throw new Error(
        "Respons ElevenLabs Speech-to-Text tidak berisi hasil transkrip tunggal."
      );
    }

    const text = typeof response.text === "string" ? response.text.trim() : "";
    const languageCode =
      typeof response.languageCode === "string" ? response.languageCode : "";
    const languageProbability =
      typeof response.languageProbability === "number"
        ? response.languageProbability
        : 0;

    const rawWords = Array.isArray(response.words) ? response.words : [];
    const words: ElevenLabsSttWord[] = rawWords.map((w) => ({
      text: typeof w.text === "string" ? w.text : "",
      start: typeof w.start === "number" ? w.start : undefined,
      end: typeof w.end === "number" ? w.end : undefined,
      type: typeof w.type === "string" ? w.type : "word",
      speakerId: typeof w.speakerId === "string" ? w.speakerId : undefined,
    }));

    const isSpeech = hasSpokenWords(text, words);
    const detectedLang = mapElevenLabsLanguageCode(languageCode);
    const speakerId = isSpeech ? extractDominantSpeakerId(words) : undefined;

    return {
      isSpeech,
      text: isSpeech ? text : "",
      languageCode,
      languageProbability,
      detectedLang,
      speakerId,
      words: isSpeech ? words : [],
    };
  }

  async createRealtimeToken(): Promise<{ token: string }> {
    const client = this.createClient();
    const res = await client.tokens.singleUse.create(
      "realtime_scribe",
      undefined,
      { timeoutInSeconds: TEST_TIMEOUT_SECONDS }
    );
    const token = typeof res?.token === "string" ? res.token.trim() : "";
    if (!token) {
      throw new Error(
        "ElevenLabs tidak mengembalikan single-use token untuk realtime_scribe."
      );
    }
    return { token };
  }

  async testConnection(): Promise<ElevenLabsSttConnectionResult> {
    const hasKey = Boolean(
      this.injectedClient || this.apiKey || process.env.ELEVENLABS_API_KEY?.trim()
    );
    if (!hasKey) {
      return {
        ok: false,
        provider: "elevenlabs",
        model: this.model,
        message: "ElevenLabs API Key belum diisi.",
      };
    }

    try {
      const client = this.createClient();
      const user = await client.user.get(undefined, {
        timeoutInSeconds: TEST_TIMEOUT_SECONDS,
      });
      const tier = user?.subscription?.tier
        ? ` (paket ${user.subscription.tier})`
        : "";
      return {
        ok: true,
        provider: "elevenlabs",
        model: this.model,
        message: `Koneksi ElevenLabs STT (${this.model}) berhasil${tier}!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: "elevenlabs",
        model: this.model,
        message: `Gagal terhubung ke ElevenLabs: ${msg}`,
      };
    }
  }
}
