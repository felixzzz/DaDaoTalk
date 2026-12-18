import { GoogleGenAI } from "@google/genai";
import { normalizeGeminiLiveModelName } from "./gemini-live";

const LIST_MODELS_TIMEOUT_MS = 12_000;

interface GeminiModelsListResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
  error?: {
    message?: string;
  };
}

export async function listGeminiLiveModels(apiKey: string): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("Gemini API Key belum diisi.");
  }

  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
    {
      headers: {
        "x-goog-api-key": trimmedKey,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(LIST_MODELS_TIMEOUT_MS),
    }
  );

  const data = (await res.json().catch(() => ({}))) as GeminiModelsListResponse;
  if (!res.ok) {
    throw new Error(
      data.error?.message || `Gagal memuat model Gemini (HTTP ${res.status}).`
    );
  }

  const models = Array.isArray(data.models) ? data.models : [];
  return models
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      return (
        typeof m.name === "string" &&
        methods.some((method) => method.toLowerCase() === "bidigeneratecontent")
      );
    })
    .map((m) => (m.name ?? "").replace(/^models\//, "").trim())
    .filter((id) => id.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

export async function createGeminiLiveEphemeralToken(options: {
  apiKey: string;
  expireMinutes?: number;
}): Promise<{ token: string; expireTime: string }> {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      "Gemini API Key belum dikonfigurasi. Silakan isi di Pengaturan terlebih dahulu."
    );
  }

  const expireMinutes = Math.min(30, Math.max(2, options.expireMinutes ?? 10));
  const now = Date.now();
  const newSessionExpireTime = new Date(now + 2 * 60_000).toISOString();
  const expireTime = new Date(now + expireMinutes * 60_000).toISOString();

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1alpha" },
  });

  const token = await ai.authTokens.create({
    config: {
      uses: 1,
      newSessionExpireTime,
      expireTime,
      httpOptions: { apiVersion: "v1alpha" },
    },
  });

  const tokenName = token?.name?.trim();
  if (!tokenName) {
    throw new Error(
      "Google Gemini API tidak mengembalikan ephemeral token untuk Live API."
    );
  }

  return {
    token: tokenName,
    expireTime,
  };
}

export async function testGeminiLiveConnection(options: {
  apiKey: string;
  model?: string;
}): Promise<{
  ok: boolean;
  provider: "gemini_live";
  model: string;
  message: string;
  availableModels?: string[];
}> {
  const apiKey = options.apiKey.trim();
  const targetModel = normalizeGeminiLiveModelName(options.model);

  if (!apiKey) {
    return {
      ok: false,
      provider: "gemini_live",
      model: targetModel,
      message: "Gemini API Key belum diisi.",
    };
  }

  try {
    const [availableModels] = await Promise.all([
      listGeminiLiveModels(apiKey),
      createGeminiLiveEphemeralToken({ apiKey, expireMinutes: 3 }),
    ]);

    const hasExactModel = availableModels.includes(targetModel);
    if (availableModels.length > 0 && !hasExactModel) {
      return {
        ok: true,
        provider: "gemini_live",
        model: targetModel,
        availableModels,
        message: `Token Ephemeral Gemini Live v1alpha berhasil dibuat! Catatan: model "${targetModel}" tidak tampak di daftar model bidiGenerateContent API Key Anda (tersedia: ${availableModels.join(", ")}).`,
      };
    }

    return {
      ok: true,
      provider: "gemini_live",
      model: targetModel,
      availableModels,
      message: `Koneksi Gemini Live API & token ephemeral v1alpha (${targetModel}) berhasil!`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      provider: "gemini_live",
      model: targetModel,
      message: `Gagal menguji Gemini Live API: ${msg}`,
    };
  }
}
