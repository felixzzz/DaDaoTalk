import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/crypto";

export type AIProviderType = "gemini" | "openrouter" | "nvidia";

export interface AppConfig {
  aiProvider: AIProviderType;
  geminiApiKey: string;
  geminiModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  nvidiaApiKey: string;
  nvidiaModel: string;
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
  vadSilenceMs: number;
  vadMaxChunkMs: number;
  vadRmsThreshold: number;
}

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";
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
  vadSilenceMs: "vad_silence_ms",
  vadMaxChunkMs: "vad_max_chunk_ms",
  vadRmsThreshold: "vad_rms_threshold",
} as const;

export function parseProvider(value: string | undefined): AIProviderType {
  if (value === "openrouter") return "openrouter";
  if (value === "nvidia") return "nvidia";
  return "gemini";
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
