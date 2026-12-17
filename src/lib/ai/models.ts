import type { AIProviderType } from "@/lib/settings";

export interface ProviderModelInfo {
  id: string;
  name: string;
  supportsAudio?: boolean;
}

interface GeminiModelsResponse {
  models?: Array<{
    name?: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
  error?: {
    message?: string;
  };
}

interface OpenAICompatModelsResponse {
  data?: Array<{
    id?: string;
    name?: string;
    architecture?: {
      input_modalities?: string[];
    };
  }>;
  error?: {
    message?: string;
  };
  detail?: string;
}

const MODELS_FETCH_TIMEOUT_MS = 15_000;

export function classifyGeminiSupportsAudio(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (/embedding|imagen|veo|gemma|aqa|bisection|text-bison|chat-bison/.test(lower)) {
    return false;
  }
  return /^gemini-(1\.5|2\.0|2\.5|3(\.\d+)?)/.test(lower);
}

export function classifyNvidiaSupportsAudio(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  return /audio|omni|speech|whisper|parakeet|canary|riva|asr|voxtral|ultravox|salmonn|phi-4-multimodal/.test(
    lower
  );
}

export function normalizeGeminiModelsResponse(
  data: GeminiModelsResponse
): ProviderModelInfo[] {
  const models = Array.isArray(data.models) ? data.models : [];
  return models
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      return (
        typeof m.name === "string" &&
        m.name.length > 0 &&
        (methods.length === 0 || methods.includes("generateContent"))
      );
    })
    .map((m) => {
      const id = (m.name ?? "").replace(/^models\//, "").trim();
      const name = (m.displayName ?? id).trim();
      const supportsAudio = classifyGeminiSupportsAudio(id);
      return { id, name, supportsAudio };
    })
    .filter((m) => m.id.length > 0)
    .sort((a, b) => {
      if (a.supportsAudio && !b.supportsAudio) return -1;
      if (!a.supportsAudio && b.supportsAudio) return 1;
      return a.id.localeCompare(b.id);
    });
}

export function normalizeOpenRouterModelsResponse(
  data: OpenAICompatModelsResponse
): ProviderModelInfo[] {
  const models = Array.isArray(data.data) ? data.data : [];
  return models
    .filter((m) => typeof m.id === "string" && m.id.trim().length > 0)
    .map((m) => {
      const id = (m.id ?? "").trim();
      const name = (m.name ?? id).trim();
      const inputModalities = m.architecture?.input_modalities ?? [];
      const supportsAudio = Array.isArray(inputModalities)
        ? inputModalities.includes("audio")
        : undefined;
      return {
        id,
        name,
        ...(supportsAudio !== undefined ? { supportsAudio } : {}),
      };
    })
    .sort((a, b) => {
      if (a.supportsAudio && !b.supportsAudio) return -1;
      if (!a.supportsAudio && b.supportsAudio) return 1;
      return a.id.localeCompare(b.id);
    });
}

export function normalizeNvidiaModelsResponse(
  data: OpenAICompatModelsResponse
): ProviderModelInfo[] {
  const models = Array.isArray(data.data) ? data.data : [];
  return models
    .filter((m) => typeof m.id === "string" && m.id.trim().length > 0)
    .map((m) => {
      const id = (m.id ?? "").trim();
      const name = (m.name ?? id).trim();
      const supportsAudio = classifyNvidiaSupportsAudio(id);
      return { id, name, supportsAudio };
    })
    .sort((a, b) => {
      if (a.supportsAudio && !b.supportsAudio) return -1;
      if (!a.supportsAudio && b.supportsAudio) return 1;
      return a.id.localeCompare(b.id);
    });
}

export async function fetchProviderModels(
  provider: AIProviderType,
  apiKey: string
): Promise<ProviderModelInfo[]> {
  const trimmedKey = apiKey.trim();

  if (provider === "gemini") {
    if (!trimmedKey) {
      throw new Error(
        "Gemini API Key belum diisi. Masukkan API Key terlebih dahulu untuk memuat daftar model."
      );
    }

    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
      {
        headers: {
          "x-goog-api-key": trimmedKey,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(MODELS_FETCH_TIMEOUT_MS),
      }
    );
    const data = (await res.json().catch(() => ({}))) as GeminiModelsResponse;
    if (!res.ok) {
      throw new Error(
        data.error?.message || `Gagal memuat model Gemini (HTTP ${res.status}).`
      );
    }
    return normalizeGeminiModelsResponse(data);
  }

  if (provider === "openrouter") {
    const headers: Record<string, string> = {};
    if (trimmedKey) {
      headers.Authorization = `Bearer ${trimmedKey}`;
    }

    const res = await fetch("https://openrouter.ai/api/v1/models", {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(MODELS_FETCH_TIMEOUT_MS),
    });
    const data = (await res
      .json()
      .catch(() => ({}))) as OpenAICompatModelsResponse;
    if (!res.ok) {
      throw new Error(
        data.error?.message ||
          `Gagal memuat model OpenRouter (HTTP ${res.status}).`
      );
    }
    return normalizeOpenRouterModelsResponse(data);
  }

  // NVIDIA NIM
  if (!trimmedKey) {
    throw new Error(
      "NVIDIA API Key belum diisi. Masukkan API Key terlebih dahulu untuk memuat daftar model."
    );
  }

  const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
    headers: {
      Authorization: `Bearer ${trimmedKey}`,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(MODELS_FETCH_TIMEOUT_MS),
  });
  const data = (await res
    .json()
    .catch(() => ({}))) as OpenAICompatModelsResponse;
  if (!res.ok) {
    throw new Error(
      data.error?.message ||
        data.detail ||
        `Gagal memuat model NVIDIA (HTTP ${res.status}).`
    );
  }
  return normalizeNvidiaModelsResponse(data);
}
