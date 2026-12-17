import { getDb } from "@/db";
import { appSettings } from "@/db/schema";

export type AIProviderType = "gemini" | "openrouter";

export interface AppConfig {
  aiProvider: AIProviderType;
  geminiApiKey: string;
  geminiModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
}

export interface PublicAppConfig {
  aiProvider: AIProviderType;
  geminiModel: string;
  openrouterModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  geminiKeyPreview: string;
  openrouterKeyPreview: string;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
}

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash";
const DEFAULT_VAD_SILENCE_MS = 900;
const DEFAULT_VAD_MAX_CHUNK_MS = 7000;

const SETTING_KEYS = {
  aiProvider: "ai_provider",
  geminiApiKey: "gemini_api_key",
  geminiModel: "gemini_model",
  openrouterApiKey: "openrouter_api_key",
  openrouterModel: "openrouter_model",
  vadSilenceMs: "vad_silence_ms",
  vadMaxChunkMs: "vad_max_chunk_ms",
} as const;

function parseProvider(value: string | undefined): AIProviderType {
  return value === "openrouter" ? "openrouter" : "gemini";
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
    hasGeminiKey: config.geminiApiKey.trim().length > 0,
    hasOpenrouterKey: config.openrouterApiKey.trim().length > 0,
    geminiKeyPreview: maskApiKey(config.geminiApiKey),
    openrouterKeyPreview: maskApiKey(config.openrouterApiKey),
    vadSilenceMs: config.vadSilenceMs,
    vadMaxChunkMs: config.vadMaxChunkMs,
  };
}

export async function getAppConfig(): Promise<AppConfig> {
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
    dbMap.get(SETTING_KEYS.geminiApiKey) ??
    process.env.GEMINI_API_KEY ??
    ""
  ).trim();

  const geminiModel = (
    dbMap.get(SETTING_KEYS.geminiModel) ??
    process.env.GEMINI_MODEL ??
    DEFAULT_GEMINI_MODEL
  ).trim() || DEFAULT_GEMINI_MODEL;

  const openrouterApiKey = (
    dbMap.get(SETTING_KEYS.openrouterApiKey) ??
    process.env.OPENROUTER_API_KEY ??
    ""
  ).trim();

  const openrouterModel = (
    dbMap.get(SETTING_KEYS.openrouterModel) ??
    process.env.OPENROUTER_MODEL ??
    DEFAULT_OPENROUTER_MODEL
  ).trim() || DEFAULT_OPENROUTER_MODEL;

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

  return {
    aiProvider,
    geminiApiKey,
    geminiModel,
    openrouterApiKey,
    openrouterModel,
    vadSilenceMs,
    vadMaxChunkMs,
  };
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
    entries.push({
      key: SETTING_KEYS.geminiApiKey,
      value: patch.geminiApiKey.trim(),
    });
  }
  if (patch.geminiModel !== undefined && patch.geminiModel.trim()) {
    entries.push({
      key: SETTING_KEYS.geminiModel,
      value: patch.geminiModel.trim(),
    });
  }
  if (patch.openrouterApiKey !== undefined) {
    entries.push({
      key: SETTING_KEYS.openrouterApiKey,
      value: patch.openrouterApiKey.trim(),
    });
  }
  if (patch.openrouterModel !== undefined && patch.openrouterModel.trim()) {
    entries.push({
      key: SETTING_KEYS.openrouterModel,
      value: patch.openrouterModel.trim(),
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

  return getPublicAppConfig();
}
