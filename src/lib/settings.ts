import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  ELEVENLABS_REALTIME_MODEL,
  ELEVENLABS_REALTIME_MODELS,
  type ElevenLabsRealtimeModel,
} from "@/lib/stt/elevenlabs-realtime";
import { DEFAULT_GEMINI_LIVE_MODEL } from "@/lib/stt/gemini-live";

export { DEFAULT_GEMINI_LIVE_MODEL };

export type AIProviderType = "gemini" | "openrouter" | "nvidia";
export type SttProviderType =
  | "ai_provider"
  | "elevenlabs"
  | "elevenlabs_wss"
  | "google_chirp_http"
  | "google_chirp_grpc"
  | "groq_whisper"
  | "gemini_live";

export const STT_PROVIDER_VALUES: readonly SttProviderType[] = [
  "ai_provider",
  "elevenlabs",
  "elevenlabs_wss",
  "google_chirp_http",
  "google_chirp_grpc",
  "groq_whisper",
  "gemini_live",
];

export interface AppConfig {
  aiProvider: AIProviderType;
  geminiApiKey: string;
  geminiModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  nvidiaApiKey: string;
  nvidiaModel: string;
  sttProvider?: SttProviderType;
  elevenlabsApiKey?: string;
  elevenlabsModel?: string;
  elevenlabsRealtimeModel?: ElevenLabsRealtimeModel;
  elevenlabsUseKeyterms?: boolean;
  googleCloudProjectId?: string;
  googleCloudLocation?: string;
  googleCloudModel?: string;
  googleCloudCredentialsJson?: string;
  googleChirpGrpcProxyUrl?: string;
  googleChirpUsePhraseSet?: boolean;
  groqApiKey?: string;
  groqModel?: string;
  geminiLiveModel?: string;
  sttAutoSleepEnabled?: boolean;
  sttAutoSleepSecs?: number;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
  vadRmsThreshold?: number;
}

export interface PublicAppConfig {
  aiProvider: AIProviderType;
  geminiModel: string;
  openrouterModel: string;
  nvidiaModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  hasNvidiaKey: boolean;
  geminiKeyPreview: string;
  openrouterKeyPreview: string;
  nvidiaKeyPreview: string;
  sttProvider: SttProviderType;
  elevenlabsModel: string;
  elevenlabsRealtimeModel: ElevenLabsRealtimeModel;
  elevenlabsUseKeyterms: boolean;
  hasElevenlabsKey: boolean;
  elevenlabsKeyPreview: string;
  googleCloudProjectId: string;
  googleCloudLocation: string;
  googleCloudModel: string;
  hasGoogleCredentials: boolean;
  googleCredentialsPreview: string;
  googleChirpGrpcProxyUrl: string;
  googleChirpUsePhraseSet: boolean;
  groqModel: string;
  hasGroqKey: boolean;
  groqKeyPreview: string;
  geminiLiveModel: string;
  sttAutoSleepEnabled: boolean;
  sttAutoSleepSecs: number;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
  vadRmsThreshold: number;
}

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";
export const DEFAULT_ELEVENLABS_STT_MODEL = "scribe_v3";
export const DEFAULT_GOOGLE_CHIRP_LOCATION = "asia-southeast1";
export const DEFAULT_GOOGLE_CHIRP_MODEL = "chirp_2";
export const DEFAULT_GOOGLE_CHIRP_GRPC_PROXY_URL = "ws://localhost:3001";
export const DEFAULT_GROQ_WHISPER_MODEL = "whisper-large-v3-turbo";
export const DEFAULT_STT_AUTO_SLEEP_SECS = 8;
const DEFAULT_VAD_SILENCE_MS = 900;
const DEFAULT_VAD_MAX_CHUNK_MS = 7000;
export const DEFAULT_VAD_RMS_THRESHOLD = 0.015;
export const MIN_VAD_RMS_THRESHOLD = 0.002;
export const MAX_VAD_RMS_THRESHOLD = 0.15;
const SETTINGS_CACHE_TTL_MS = 30_000;

const globalForSettingsCache = globalThis as typeof globalThis & {
  __dadaotalkSettingsCache?: {
    value: AppConfig & { vadRmsThreshold: number };
    expiresAt: number;
  };
};

export function invalidateSettingsCache(): void {
  globalForSettingsCache.__dadaotalkSettingsCache = undefined;
}

const SETTING_KEYS = {
  aiProvider: "ai_provider",
  geminiApiKey: "gemini_api_key",
  geminiModel: "gemini_model",
  openrouterApiKey: "openrouter_api_key",
  openrouterModel: "openrouter_model",
  nvidiaApiKey: "nvidia_api_key",
  nvidiaModel: "nvidia_model",
  sttProvider: "stt_provider",
  elevenlabsApiKey: "elevenlabs_api_key",
  elevenlabsModel: "elevenlabs_model",
  elevenlabsRealtimeModel: "elevenlabs_realtime_model",
  elevenlabsUseKeyterms: "elevenlabs_use_keyterms",
  googleCloudProjectId: "google_cloud_project_id",
  googleCloudLocation: "google_cloud_location",
  googleCloudModel: "google_cloud_model",
  googleCloudCredentialsJson: "google_cloud_credentials_json",
  googleChirpGrpcProxyUrl: "google_chirp_grpc_proxy_url",
  googleChirpUsePhraseSet: "google_chirp_use_phrase_set",
  groqApiKey: "groq_api_key",
  groqModel: "groq_model",
  geminiLiveModel: "gemini_live_model",
  sttAutoSleepEnabled: "stt_auto_sleep_enabled",
  sttAutoSleepSecs: "stt_auto_sleep_secs",
  vadSilenceMs: "vad_silence_ms",
  vadMaxChunkMs: "vad_max_chunk_ms",
  vadRmsThreshold: "vad_rms_threshold",
} as const;

export function parseProvider(value: string | undefined): AIProviderType {
  if (value === "openrouter") return "openrouter";
  if (value === "nvidia") return "nvidia";
  return "gemini";
}

export function parseSttProvider(
  value: string | undefined,
  hasElevenlabsKey: boolean,
  hasGoogleCredentials = false,
  hasGroqKey = false
): SttProviderType {
  if (
    value === "ai_provider" ||
    value === "elevenlabs" ||
    value === "elevenlabs_wss" ||
    value === "google_chirp_http" ||
    value === "google_chirp_grpc" ||
    value === "groq_whisper" ||
    value === "gemini_live"
  ) {
    return value;
  }
  if (hasElevenlabsKey) return "elevenlabs";
  if (hasGroqKey) return "groq_whisper";
  if (hasGoogleCredentials) return "google_chirp_http";
  return "ai_provider";
}

export function parseElevenLabsRealtimeModel(
  value: string | undefined
): ElevenLabsRealtimeModel {
  if (
    value &&
    (ELEVENLABS_REALTIME_MODELS as readonly string[]).includes(value)
  ) {
    return value as ElevenLabsRealtimeModel;
  }
  return ELEVENLABS_REALTIME_MODEL;
}

function parseGoogleCredentialsMeta(raw: string | undefined): {
  clientEmail: string;
  projectId: string;
} {
  if (!raw || !raw.trim()) {
    return { clientEmail: "", projectId: "" };
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      clientEmail:
        typeof parsed.client_email === "string"
          ? parsed.client_email.trim()
          : "",
      projectId:
        typeof parsed.project_id === "string" ? parsed.project_id.trim() : "",
    };
  } catch {
    return { clientEmail: "", projectId: "" };
  }
}

function parseIntClamped(
  value: string | number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === undefined || value === "") return fallback;
  const parsed = typeof value === "number" ? value : Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export function parseVadRmsThreshold(
  value: string | number | undefined
): number {
  if (value === undefined || value === "") return DEFAULT_VAD_RMS_THRESHOLD;
  const parsed = typeof value === "number" ? value : Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return DEFAULT_VAD_RMS_THRESHOLD;
  const clamped = Math.min(
    MAX_VAD_RMS_THRESHOLD,
    Math.max(MIN_VAD_RMS_THRESHOLD, parsed)
  );
  return Math.round(clamped * 10000) / 10000;
}

function safeDecryptSecret(raw: string | undefined, keyName: string): string {
  if (!raw) return "";
  try {
    return decryptSecret(raw).trim();
  } catch (err) {
    console.warn(`[settings] Gagal mendekripsi ${keyName}:`, err);
    return "";
  }
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function toPublicAppConfig(config: AppConfig): PublicAppConfig {
  const elevenlabsApiKey = config.elevenlabsApiKey ?? "";
  const hasElevenlabsKey = elevenlabsApiKey.trim().length > 0;
  const googleCredentialsJson = config.googleCloudCredentialsJson ?? "";
  const googleMeta = parseGoogleCredentialsMeta(googleCredentialsJson);
  const hasGoogleCredentials = googleCredentialsJson.trim().length > 0;
  const googleCloudProjectId =
    (config.googleCloudProjectId ?? "").trim() || googleMeta.projectId;
  const groqApiKey = config.groqApiKey ?? "";
  const hasGroqKey = groqApiKey.trim().length > 0;

  return {
    aiProvider: config.aiProvider,
    geminiModel: config.geminiModel,
    openrouterModel: config.openrouterModel,
    nvidiaModel: config.nvidiaModel,
    hasGeminiKey: config.geminiApiKey.trim().length > 0,
    hasOpenrouterKey: config.openrouterApiKey.trim().length > 0,
    hasNvidiaKey: config.nvidiaApiKey.trim().length > 0,
    geminiKeyPreview: maskApiKey(config.geminiApiKey),
    openrouterKeyPreview: maskApiKey(config.openrouterApiKey),
    nvidiaKeyPreview: maskApiKey(config.nvidiaApiKey),
    sttProvider: parseSttProvider(
      config.sttProvider,
      hasElevenlabsKey,
      hasGoogleCredentials,
      hasGroqKey
    ),
    elevenlabsModel:
      (config.elevenlabsModel ?? "").trim() || DEFAULT_ELEVENLABS_STT_MODEL,
    elevenlabsRealtimeModel: parseElevenLabsRealtimeModel(
      config.elevenlabsRealtimeModel
    ),
    elevenlabsUseKeyterms: Boolean(config.elevenlabsUseKeyterms),
    hasElevenlabsKey,
    elevenlabsKeyPreview: maskApiKey(elevenlabsApiKey),
    googleCloudProjectId,
    googleCloudLocation:
      (config.googleCloudLocation ?? "").trim() ||
      DEFAULT_GOOGLE_CHIRP_LOCATION,
    googleCloudModel:
      (config.googleCloudModel ?? "").trim() || DEFAULT_GOOGLE_CHIRP_MODEL,
    hasGoogleCredentials,
    googleCredentialsPreview: googleMeta.clientEmail,
    googleChirpGrpcProxyUrl:
      (config.googleChirpGrpcProxyUrl ?? "").trim() ||
      DEFAULT_GOOGLE_CHIRP_GRPC_PROXY_URL,
    googleChirpUsePhraseSet: config.googleChirpUsePhraseSet ?? true,
    groqModel: (config.groqModel ?? "").trim() || DEFAULT_GROQ_WHISPER_MODEL,
    hasGroqKey,
    groqKeyPreview: maskApiKey(groqApiKey),
    geminiLiveModel:
      (config.geminiLiveModel ?? "").trim() || DEFAULT_GEMINI_LIVE_MODEL,
    sttAutoSleepEnabled: config.sttAutoSleepEnabled ?? true,
    sttAutoSleepSecs: parseIntClamped(
      config.sttAutoSleepSecs,
      DEFAULT_STT_AUTO_SLEEP_SECS,
      3,
      60
    ),
    vadSilenceMs: config.vadSilenceMs,
    vadMaxChunkMs: config.vadMaxChunkMs,
    vadRmsThreshold: parseVadRmsThreshold(config.vadRmsThreshold),
  };
}

export async function getAppConfig(): Promise<
  AppConfig & { vadRmsThreshold: number }
> {
  const bypassCache = Boolean(process.env.VITEST);
  const cached = globalForSettingsCache.__dadaotalkSettingsCache;
  if (!bypassCache && cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const dbMap = new Map<string, string>();

  try {
    const db = getDb();
    const rows = await db.select().from(appSettings);
    for (const row of rows) {
      dbMap.set(row.key, row.value);
    }
  } catch (err) {
    // Allow fallback to environment variables if DB is not yet initialized in local/test runs
    if (process.env.DATABASE_URL) {
      console.warn("[settings] Gagal membaca app_settings dari database:", err);
    }
  }

  const aiProvider = parseProvider(
    dbMap.get(SETTING_KEYS.aiProvider) ?? process.env.AI_PROVIDER
  );

  const geminiApiKey = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.geminiApiKey),
      SETTING_KEYS.geminiApiKey
    ) ||
    process.env.GEMINI_API_KEY ||
    ""
  ).trim();

  const geminiModel = (
    dbMap.get(SETTING_KEYS.geminiModel) ??
    process.env.GEMINI_MODEL ??
    DEFAULT_GEMINI_MODEL
  ).trim() || DEFAULT_GEMINI_MODEL;

  const openrouterApiKey = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.openrouterApiKey),
      SETTING_KEYS.openrouterApiKey
    ) ||
    process.env.OPENROUTER_API_KEY ||
    ""
  ).trim();

  const openrouterModel = (
    dbMap.get(SETTING_KEYS.openrouterModel) ??
    process.env.OPENROUTER_MODEL ??
    DEFAULT_OPENROUTER_MODEL
  ).trim() || DEFAULT_OPENROUTER_MODEL;

  const nvidiaApiKey = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.nvidiaApiKey),
      SETTING_KEYS.nvidiaApiKey
    ) ||
    process.env.NVIDIA_API_KEY ||
    ""
  ).trim();

  const nvidiaModel = (
    dbMap.get(SETTING_KEYS.nvidiaModel) ??
    process.env.NVIDIA_MODEL ??
    DEFAULT_NVIDIA_MODEL
  ).trim() || DEFAULT_NVIDIA_MODEL;

  const elevenlabsApiKey = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.elevenlabsApiKey),
      SETTING_KEYS.elevenlabsApiKey
    ) ||
    process.env.ELEVENLABS_API_KEY ||
    ""
  ).trim();

  const elevenlabsModel = (
    dbMap.get(SETTING_KEYS.elevenlabsModel) ??
    process.env.ELEVENLABS_STT_MODEL ??
    DEFAULT_ELEVENLABS_STT_MODEL
  ).trim() || DEFAULT_ELEVENLABS_STT_MODEL;

  const elevenlabsRealtimeModel = parseElevenLabsRealtimeModel(
    dbMap.get(SETTING_KEYS.elevenlabsRealtimeModel) ??
      process.env.ELEVENLABS_REALTIME_MODEL
  );

  const googleCloudCredentialsJson = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.googleCloudCredentialsJson),
      SETTING_KEYS.googleCloudCredentialsJson
    ) ||
    process.env.GOOGLE_CLOUD_CREDENTIALS_JSON ||
    ""
  ).trim();

  const googleMeta = parseGoogleCredentialsMeta(googleCloudCredentialsJson);

  const googleCloudProjectId = (
    dbMap.get(SETTING_KEYS.googleCloudProjectId) ??
    process.env.GOOGLE_CLOUD_PROJECT_ID ??
    googleMeta.projectId
  ).trim();

  const googleCloudLocation = (
    dbMap.get(SETTING_KEYS.googleCloudLocation) ??
    process.env.GOOGLE_CLOUD_LOCATION ??
    DEFAULT_GOOGLE_CHIRP_LOCATION
  ).trim() || DEFAULT_GOOGLE_CHIRP_LOCATION;

  const googleCloudModel = (
    dbMap.get(SETTING_KEYS.googleCloudModel) ??
    process.env.GOOGLE_CLOUD_STT_MODEL ??
    DEFAULT_GOOGLE_CHIRP_MODEL
  ).trim() || DEFAULT_GOOGLE_CHIRP_MODEL;

  const googleChirpGrpcProxyUrl = (
    dbMap.get(SETTING_KEYS.googleChirpGrpcProxyUrl) ??
    process.env.NEXT_PUBLIC_CHIRP_WS_URL ??
    DEFAULT_GOOGLE_CHIRP_GRPC_PROXY_URL
  ).trim() || DEFAULT_GOOGLE_CHIRP_GRPC_PROXY_URL;

  const rawUsePhraseSet = dbMap.get(SETTING_KEYS.googleChirpUsePhraseSet);
  const googleChirpUsePhraseSet =
    rawUsePhraseSet === undefined
      ? true
      : rawUsePhraseSet === "true" || rawUsePhraseSet === "1";

  const groqApiKey = (
    safeDecryptSecret(
      dbMap.get(SETTING_KEYS.groqApiKey),
      SETTING_KEYS.groqApiKey
    ) ||
    process.env.GROQ_API_KEY ||
    ""
  ).trim();

  const groqModel = (
    dbMap.get(SETTING_KEYS.groqModel) ??
    process.env.GROQ_WHISPER_MODEL ??
    DEFAULT_GROQ_WHISPER_MODEL
  ).trim() || DEFAULT_GROQ_WHISPER_MODEL;

  const geminiLiveModel = (
    dbMap.get(SETTING_KEYS.geminiLiveModel) ??
    process.env.GEMINI_LIVE_MODEL ??
    DEFAULT_GEMINI_LIVE_MODEL
  ).trim() || DEFAULT_GEMINI_LIVE_MODEL;

  const sttProvider = parseSttProvider(
    dbMap.get(SETTING_KEYS.sttProvider) ?? process.env.STT_PROVIDER,
    Boolean(elevenlabsApiKey),
    Boolean(googleCloudCredentialsJson),
    Boolean(groqApiKey)
  );

  const rawUseKeyterms =
    dbMap.get(SETTING_KEYS.elevenlabsUseKeyterms) ??
    process.env.ELEVENLABS_USE_KEYTERMS;
  const elevenlabsUseKeyterms =
    rawUseKeyterms === "true" || rawUseKeyterms === "1";

  const rawAutoSleepEnabled = dbMap.get(SETTING_KEYS.sttAutoSleepEnabled);
  const sttAutoSleepEnabled =
    rawAutoSleepEnabled === undefined
      ? true
      : rawAutoSleepEnabled === "true" || rawAutoSleepEnabled === "1";

  const sttAutoSleepSecs = parseIntClamped(
    dbMap.get(SETTING_KEYS.sttAutoSleepSecs),
    DEFAULT_STT_AUTO_SLEEP_SECS,
    3,
    60
  );

  const vadSilenceMs = parseIntClamped(
    dbMap.get(SETTING_KEYS.vadSilenceMs) ?? process.env.VAD_SILENCE_MS,
    DEFAULT_VAD_SILENCE_MS,
    300,
    5000
  );

  const vadMaxChunkMs = parseIntClamped(
    dbMap.get(SETTING_KEYS.vadMaxChunkMs) ?? process.env.VAD_MAX_CHUNK_MS,
    DEFAULT_VAD_MAX_CHUNK_MS,
    2000,
    30000
  );

  const vadRmsThreshold = parseVadRmsThreshold(
    dbMap.get(SETTING_KEYS.vadRmsThreshold) ?? process.env.VAD_RMS_THRESHOLD
  );

  const resolved: AppConfig & { vadRmsThreshold: number } = {
    aiProvider,
    geminiApiKey,
    geminiModel,
    openrouterApiKey,
    openrouterModel,
    nvidiaApiKey,
    nvidiaModel,
    sttProvider,
    elevenlabsApiKey,
    elevenlabsModel,
    elevenlabsRealtimeModel,
    elevenlabsUseKeyterms,
    googleCloudProjectId,
    googleCloudLocation,
    googleCloudModel,
    googleCloudCredentialsJson,
    googleChirpGrpcProxyUrl,
    googleChirpUsePhraseSet,
    groqApiKey,
    groqModel,
    geminiLiveModel,
    sttAutoSleepEnabled,
    sttAutoSleepSecs,
    vadSilenceMs,
    vadMaxChunkMs,
    vadRmsThreshold,
  };

  if (!bypassCache) {
    globalForSettingsCache.__dadaotalkSettingsCache = {
      value: resolved,
      expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
    };
  }

  return resolved;
}

export async function getPublicAppConfig(): Promise<PublicAppConfig> {
  const config = await getAppConfig();
  return toPublicAppConfig(config);
}

export async function updateAppConfig(
  patch: Partial<AppConfig>
): Promise<PublicAppConfig> {
  const db = getDb();
  const entries: Array<{ key: string; value: string }> = [];

  if (patch.aiProvider !== undefined) {
    entries.push({
      key: SETTING_KEYS.aiProvider,
      value: parseProvider(patch.aiProvider),
    });
  }
  if (patch.geminiApiKey !== undefined) {
    const trimmed = patch.geminiApiKey.trim();
    entries.push({
      key: SETTING_KEYS.geminiApiKey,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (patch.geminiModel !== undefined && patch.geminiModel.trim()) {
    entries.push({
      key: SETTING_KEYS.geminiModel,
      value: patch.geminiModel.trim(),
    });
  }
  if (patch.openrouterApiKey !== undefined) {
    const trimmed = patch.openrouterApiKey.trim();
    entries.push({
      key: SETTING_KEYS.openrouterApiKey,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (patch.openrouterModel !== undefined && patch.openrouterModel.trim()) {
    entries.push({
      key: SETTING_KEYS.openrouterModel,
      value: patch.openrouterModel.trim(),
    });
  }
  if (patch.nvidiaApiKey !== undefined) {
    const trimmed = patch.nvidiaApiKey.trim();
    entries.push({
      key: SETTING_KEYS.nvidiaApiKey,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (patch.nvidiaModel !== undefined && patch.nvidiaModel.trim()) {
    entries.push({
      key: SETTING_KEYS.nvidiaModel,
      value: patch.nvidiaModel.trim(),
    });
  }
  if (patch.sttProvider !== undefined) {
    entries.push({
      key: SETTING_KEYS.sttProvider,
      value: parseSttProvider(patch.sttProvider, false, false),
    });
  }
  if (patch.elevenlabsApiKey !== undefined) {
    const trimmed = patch.elevenlabsApiKey.trim();
    entries.push({
      key: SETTING_KEYS.elevenlabsApiKey,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (patch.elevenlabsModel !== undefined && patch.elevenlabsModel.trim()) {
    entries.push({
      key: SETTING_KEYS.elevenlabsModel,
      value: patch.elevenlabsModel.trim(),
    });
  }
  if (patch.elevenlabsRealtimeModel !== undefined) {
    entries.push({
      key: SETTING_KEYS.elevenlabsRealtimeModel,
      value: parseElevenLabsRealtimeModel(patch.elevenlabsRealtimeModel),
    });
  }
  if (patch.elevenlabsUseKeyterms !== undefined) {
    entries.push({
      key: SETTING_KEYS.elevenlabsUseKeyterms,
      value: patch.elevenlabsUseKeyterms ? "true" : "false",
    });
  }
  if (patch.googleCloudProjectId !== undefined) {
    entries.push({
      key: SETTING_KEYS.googleCloudProjectId,
      value: patch.googleCloudProjectId.trim(),
    });
  }
  if (patch.googleCloudLocation !== undefined && patch.googleCloudLocation.trim()) {
    entries.push({
      key: SETTING_KEYS.googleCloudLocation,
      value: patch.googleCloudLocation.trim(),
    });
  }
  if (patch.googleCloudModel !== undefined && patch.googleCloudModel.trim()) {
    entries.push({
      key: SETTING_KEYS.googleCloudModel,
      value: patch.googleCloudModel.trim(),
    });
  }
  if (patch.googleCloudCredentialsJson !== undefined) {
    const trimmed = patch.googleCloudCredentialsJson.trim();
    entries.push({
      key: SETTING_KEYS.googleCloudCredentialsJson,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (
    patch.googleChirpGrpcProxyUrl !== undefined &&
    patch.googleChirpGrpcProxyUrl.trim()
  ) {
    entries.push({
      key: SETTING_KEYS.googleChirpGrpcProxyUrl,
      value: patch.googleChirpGrpcProxyUrl.trim(),
    });
  }
  if (patch.googleChirpUsePhraseSet !== undefined) {
    entries.push({
      key: SETTING_KEYS.googleChirpUsePhraseSet,
      value: patch.googleChirpUsePhraseSet ? "true" : "false",
    });
  }
  if (patch.groqApiKey !== undefined) {
    const trimmed = patch.groqApiKey.trim();
    entries.push({
      key: SETTING_KEYS.groqApiKey,
      value: trimmed ? encryptSecret(trimmed) : "",
    });
  }
  if (patch.groqModel !== undefined && patch.groqModel.trim()) {
    entries.push({
      key: SETTING_KEYS.groqModel,
      value: patch.groqModel.trim(),
    });
  }
  if (patch.geminiLiveModel !== undefined && patch.geminiLiveModel.trim()) {
    entries.push({
      key: SETTING_KEYS.geminiLiveModel,
      value: patch.geminiLiveModel.trim(),
    });
  }
  if (patch.sttAutoSleepEnabled !== undefined) {
    entries.push({
      key: SETTING_KEYS.sttAutoSleepEnabled,
      value: patch.sttAutoSleepEnabled ? "true" : "false",
    });
  }
  if (patch.sttAutoSleepSecs !== undefined) {
    entries.push({
      key: SETTING_KEYS.sttAutoSleepSecs,
      value: String(
        parseIntClamped(patch.sttAutoSleepSecs, DEFAULT_STT_AUTO_SLEEP_SECS, 3, 60)
      ),
    });
  }
  if (patch.vadSilenceMs !== undefined) {
    entries.push({
      key: SETTING_KEYS.vadSilenceMs,
      value: String(
        parseIntClamped(patch.vadSilenceMs, DEFAULT_VAD_SILENCE_MS, 300, 5000)
      ),
    });
  }
  if (patch.vadMaxChunkMs !== undefined) {
    entries.push({
      key: SETTING_KEYS.vadMaxChunkMs,
      value: String(
        parseIntClamped(
          patch.vadMaxChunkMs,
          DEFAULT_VAD_MAX_CHUNK_MS,
          2000,
          30000
        )
      ),
    });
  }
  if (patch.vadRmsThreshold !== undefined) {
    entries.push({
      key: SETTING_KEYS.vadRmsThreshold,
      value: String(parseVadRmsThreshold(patch.vadRmsThreshold)),
    });
  }

  const now = new Date();
  for (const entry of entries) {
    await db
      .insert(appSettings)
      .values({
        key: entry.key,
        value: entry.value,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: entry.value,
          updatedAt: now,
        },
      });
  }

  invalidateSettingsCache();
  return getPublicAppConfig();
}
