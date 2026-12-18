import { v2, type protos } from "@google-cloud/speech";
import type { DetectedLanguage, TranslationDirection } from "@/db/schema";
import type { GlossaryItemForPrompt } from "@/lib/ai/types";

export const DEFAULT_GOOGLE_CHIRP_MODEL = "chirp_2";
export const GOOGLE_CHIRP_MODELS = ["chirp_2", "chirp_3"] as const;
export const DEFAULT_GOOGLE_CHIRP_LOCATION = "asia-southeast1";
export const GOOGLE_CHIRP_LOCATIONS = [
  "asia-southeast1",
  "us-central1",
  "us",
  "eu",
] as const;
export const DEFAULT_GOOGLE_CHIRP_GRPC_PROXY_URL = "ws://localhost:3001";

const RECOGNIZE_TIMEOUT_MS = 25_000;
const TEST_TIMEOUT_MS = 15_000;
const MAX_PHRASE_CHARS = 100;
const DEFAULT_PHRASE_BOOST = 10;

export interface GoogleServiceAccountCredentials {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export interface GoogleChirpSttInput {
  audioBase64: string;
  direction: TranslationDirection;
  glossary: GlossaryItemForPrompt[];
  usePhraseSet?: boolean;
}

export interface GoogleChirpSttResult {
  isSpeech: boolean;
  text: string;
  languageCode: string;
  detectedLang: DetectedLanguage;
}

export interface GoogleChirpConnectionResult {
  ok: boolean;
  provider: "google_chirp";
  model: string;
  message: string;
}

export function parseGoogleServiceAccountJson(
  raw: string
): GoogleServiceAccountCredentials {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(
      "Kredensial JSON Google Cloud Service Account masih kosong."
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new Error(
      "Format JSON Google Cloud Service Account tidak valid. Pastikan Anda menempelkan isi file JSON lengkap."
    );
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Kredensial JSON Google Cloud harus berupa objek JSON.");
  }

  const record = parsed as Record<string, unknown>;
  const clientEmail =
    typeof record.client_email === "string" ? record.client_email.trim() : "";
  const privateKey =
    typeof record.private_key === "string" ? record.private_key : "";
  const projectId =
    typeof record.project_id === "string" ? record.project_id.trim() : undefined;

  if (!clientEmail || !privateKey) {
    throw new Error(
      'JSON Service Account harus memiliki field "client_email" dan "private_key".'
    );
  }

  return {
    client_email: clientEmail,
    private_key: privateKey,
    ...(projectId ? { project_id: projectId } : {}),
  };
}

export function extractGoogleCredentialsPreview(raw: string): string {
  if (!raw || !raw.trim()) return "";
  try {
    const parsed = parseGoogleServiceAccountJson(raw);
    return parsed.client_email;
  } catch {
    return "";
  }
}

export function resolveGoogleProjectId(
  explicitProjectId?: string,
  credentialsJson?: string
): string {
  const trimmed = (explicitProjectId ?? "").trim();
  if (trimmed) return trimmed;
  if (credentialsJson && credentialsJson.trim()) {
    try {
      const parsed = parseGoogleServiceAccountJson(credentialsJson);
      if (parsed.project_id) return parsed.project_id;
    } catch {
      // ignore invalid JSON here; validated when creating client
    }
  }
  return (process.env.GOOGLE_CLOUD_PROJECT_ID ?? "").trim();
}

export function buildGoogleApiEndpoint(location: string): string {
  const clean = location.trim() || DEFAULT_GOOGLE_CHIRP_LOCATION;
  if (clean === "global") {
    return "speech.googleapis.com";
  }
  return `${clean}-speech.googleapis.com`;
}

export function buildGoogleRecognizerPath(
  projectId: string,
  location: string
): string {
  const cleanProject = projectId.trim();
  const cleanLocation = location.trim() || DEFAULT_GOOGLE_CHIRP_LOCATION;
  return `projects/${cleanProject}/locations/${cleanLocation}/recognizers/_`;
}

export function mapDirectionToGoogleLanguageCodes(
  direction: TranslationDirection
): string[] {
  if (direction === "id-to-zh") {
    return ["id-ID", "cmn-Hant-TW"];
  }
  if (direction === "zh-to-id") {
    return ["cmn-Hant-TW", "id-ID"];
  }
  return ["id-ID", "cmn-Hant-TW"];
}

export function buildGoogleAdaptationPhrases(
  glossary: GlossaryItemForPrompt[],
  maxPhrases = 100
): Array<{ value: string; boost: number }> {
  const seen = new Set<string>();
  const phrases: Array<{ value: string; boost: number }> = [];

  const tryAdd = (rawTerm: string) => {
    if (phrases.length >= maxPhrases) return;
    const value = rawTerm.trim().replace(/\s+/g, " ");
    if (!value || value.length > MAX_PHRASE_CHARS) return;

    const dedupeKey = value.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    phrases.push({ value, boost: DEFAULT_PHRASE_BOOST });
  };

  for (const item of glossary) {
    tryAdd(item.termId);
    tryAdd(item.termZhTw);
    if (phrases.length >= maxPhrases) break;
  }

  return phrases;
}

export function mapGoogleLanguageCode(code?: string): DetectedLanguage {
  const normalized = (code ?? "").trim().toLowerCase();
  if (
    normalized.startsWith("zh") ||
    normalized.startsWith("cmn") ||
    normalized.startsWith("yue")
  ) {
    return "zh-TW";
  }
  return "id";
}

export class GoogleChirpSttProvider {
  readonly projectId: string;
  readonly location: string;
  readonly model: string;
  private readonly credentialsJson: string;
  private readonly useRest: boolean;
  private readonly injectedClient?: v2.SpeechClient;

  constructor(options?: {
    projectId?: string;
    location?: string;
    model?: string;
    credentialsJson?: string;
    useRest?: boolean;
    client?: v2.SpeechClient;
  }) {
    this.credentialsJson = (
      options?.credentialsJson ??
      process.env.GOOGLE_CLOUD_CREDENTIALS_JSON ??
      ""
    ).trim();
    this.projectId = resolveGoogleProjectId(
      options?.projectId,
      this.credentialsJson
    );
    this.location =
      (options?.location ?? process.env.GOOGLE_CLOUD_LOCATION ?? "").trim() ||
      DEFAULT_GOOGLE_CHIRP_LOCATION;
    this.model =
      (options?.model ?? process.env.GOOGLE_CLOUD_STT_MODEL ?? "").trim() ||
      DEFAULT_GOOGLE_CHIRP_MODEL;
    this.useRest = options?.useRest ?? true;
    this.injectedClient = options?.client;
  }

  createClient(): v2.SpeechClient {
    if (this.injectedClient) {
      return this.injectedClient;
    }

    const apiEndpoint = buildGoogleApiEndpoint(this.location);
    const transportOpts = this.useRest ? { fallback: true } : {};
    if (this.credentialsJson) {
      const credentials = parseGoogleServiceAccountJson(this.credentialsJson);
      return new v2.SpeechClient({
        apiEndpoint,
        ...transportOpts,
        credentials: {
          client_email: credentials.client_email,
          private_key: credentials.private_key,
        },
        ...(this.projectId ? { projectId: this.projectId } : {}),
      });
    }

    if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
      return new v2.SpeechClient({
        apiEndpoint,
        ...transportOpts,
        ...(this.projectId ? { projectId: this.projectId } : {}),
      });
    }

    throw new Error(
      "Kredensial Google Cloud Service Account belum dikonfigurasi. Silakan tempel/unggah JSON Service Account di halaman Pengaturan."
    );
  }

  getRecognizerPath(): string {
    if (!this.projectId) {
      throw new Error(
        "Google Cloud Project ID belum dikonfigurasi. Pastikan Project ID diisi atau ada di dalam JSON Service Account."
      );
    }
    return buildGoogleRecognizerPath(this.projectId, this.location);
  }

  buildStreamingRecognitionConfig(options: {
    direction: TranslationDirection;
    glossary: GlossaryItemForPrompt[];
    usePhraseSet?: boolean;
  }): protos.google.cloud.speech.v2.IStreamingRecognitionConfig {
    const languageCodes = mapDirectionToGoogleLanguageCodes(options.direction);
    const phrases =
      options.usePhraseSet === false
        ? []
        : buildGoogleAdaptationPhrases(options.glossary);

    return {
      config: {
        explicitDecodingConfig: {
          encoding: "LINEAR16",
          sampleRateHertz: 16000,
          audioChannelCount: 1,
        },
        languageCodes,
        model: this.model,
        features: {
          enableAutomaticPunctuation: true,
        },
        ...(phrases.length > 0
          ? {
              adaptation: {
                phraseSets: [{ inlinePhraseSet: { phrases } }],
              },
            }
          : {}),
      },
      streamingFeatures: {
        interimResults: true,
        enableVoiceActivityEvents: true,
      },
    };
  }

  async transcribe(
    input: GoogleChirpSttInput
  ): Promise<GoogleChirpSttResult> {
    const client = this.createClient();
    const recognizer = this.getRecognizerPath();
    const languageCodes = mapDirectionToGoogleLanguageCodes(input.direction);
    const phrases =
      input.usePhraseSet === false
        ? []
        : buildGoogleAdaptationPhrases(input.glossary);

    const request: protos.google.cloud.speech.v2.IRecognizeRequest = {
      recognizer,
      config: {
        autoDecodingConfig: {},
        languageCodes,
        model: this.model,
        features: {
          enableAutomaticPunctuation: true,
        },
        ...(phrases.length > 0
          ? {
              adaptation: {
                phraseSets: [{ inlinePhraseSet: { phrases } }],
              },
            }
          : {}),
      },
      content: Buffer.from(input.audioBase64, "base64"),
    };

    const [response] = await client.recognize(request, {
      timeout: RECOGNIZE_TIMEOUT_MS,
    });

    const results = Array.isArray(response?.results) ? response.results : [];
    const transcripts: string[] = [];
    let firstLang = "";

    for (const r of results) {
      if (!firstLang && typeof r.languageCode === "string" && r.languageCode) {
        firstLang = r.languageCode;
      }
      const alt = r.alternatives?.[0];
      const t = typeof alt?.transcript === "string" ? alt.transcript.trim() : "";
      if (t) transcripts.push(t);
    }

    const text = transcripts.join(" ").trim();
    const isSpeech = text.length > 0;

    return {
      isSpeech,
      text,
      languageCode: firstLang || languageCodes[0] || "id-ID",
      detectedLang: mapGoogleLanguageCode(firstLang || languageCodes[0]),
    };
  }

  async testConnection(): Promise<GoogleChirpConnectionResult> {
    try {
      const client = this.createClient();
      if (!this.projectId) {
        return {
          ok: false,
          provider: "google_chirp",
          model: this.model,
          message:
            "Google Cloud Project ID belum diisi dan tidak ditemukan di JSON Service Account.",
        };
      }

      const parent = `projects/${this.projectId}/locations/${this.location}`;
      await client.listRecognizers(
        { parent, pageSize: 1 },
        { timeout: TEST_TIMEOUT_MS }
      );

      return {
        ok: true,
        provider: "google_chirp",
        model: this.model,
        message: `Koneksi Google Cloud STT (${this.model} @ ${this.location}) berhasil!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        provider: "google_chirp",
        model: this.model,
        message: `Gagal terhubung ke Google Cloud STT: ${msg}`,
      };
    }
  }
}
