export type AiProviderKind = "gemini" | "openrouter" | "nvidia";

export type SttProviderKind =
  | "ai_provider"
  | "elevenlabs"
  | "elevenlabs_wss"
  | "google_chirp_http"
  | "google_chirp_grpc"
  | "groq_whisper"
  | "gemini_live";

export interface SettingsSummaryInput {
  aiProvider: AiProviderKind;
  geminiModel: string;
  openrouterModel: string;
  nvidiaModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  hasNvidiaKey: boolean;
  sttProvider?: SttProviderKind;
  elevenlabsModel?: string;
  elevenlabsRealtimeModel?: string;
  hasElevenlabsKey?: boolean;
  googleCloudModel?: string;
  hasGoogleCredentials?: boolean;
  groqModel?: string;
  hasGroqKey?: boolean;
  geminiLiveModel?: string;
}

export interface TranslationDisplaySummary {
  providerLabel: string;
  modelLabel: string;
  badgeText: string;
  isReady: boolean;
}

export interface SttDisplaySummary {
  providerLabel: string;
  transportLabel: string;
  modelLabel: string;
  badgeText: string;
  isReady: boolean;
  isStreaming: boolean;
}

export function formatTranslationSummary(
  settings: SettingsSummaryInput | null
): TranslationDisplaySummary | null {
  if (!settings) return null;

  switch (settings.aiProvider) {
    case "openrouter": {
      const model =
        settings.openrouterModel?.trim() || "google/gemini-2.5-flash";
      return {
        providerLabel: "OpenRouter",
        modelLabel: model,
        badgeText: `Terjemahan: OpenRouter · ${model}`,
        isReady: Boolean(settings.hasOpenrouterKey),
      };
    }
    case "nvidia": {
      const model =
        settings.nvidiaModel?.trim() || "meta/llama-3.3-70b-instruct";
      return {
        providerLabel: "NVIDIA NIM",
        modelLabel: model,
        badgeText: `Terjemahan: NVIDIA NIM · ${model}`,
        isReady: Boolean(settings.hasNvidiaKey),
      };
    }
    case "gemini":
    default: {
      const model = settings.geminiModel?.trim() || "gemini-2.5-flash";
      return {
        providerLabel: "Gemini",
        modelLabel: model,
        badgeText: `Terjemahan: Gemini · ${model}`,
        isReady: Boolean(settings.hasGeminiKey),
      };
    }
  }
}

export function formatSttSummary(
  settings: SettingsSummaryInput | null
): SttDisplaySummary | null {
  if (!settings) return null;

  const translationSummary = formatTranslationSummary(settings);
  const stt = settings.sttProvider ?? "ai_provider";

  switch (stt) {
    case "groq_whisper": {
      const model = settings.groqModel?.trim() || "whisper-large-v3-turbo";
      return {
        providerLabel: "Groq Whisper",
        transportLabel: "HTTP",
        modelLabel: model,
        badgeText: `STT: Groq Whisper · ${model}`,
        isReady: Boolean(settings.hasGroqKey),
        isStreaming: false,
      };
    }
    case "gemini_live": {
      const model =
        settings.geminiLiveModel?.trim() ||
        "gemini-2.5-flash-native-audio-preview-12-2025";
      return {
        providerLabel: "Gemini Live",
        transportLabel: "WSS",
        modelLabel: model,
        badgeText: `STT: Gemini Live · ${model}`,
        isReady: Boolean(settings.hasGeminiKey),
        isStreaming: true,
      };
    }
    case "elevenlabs": {
      const model = settings.elevenlabsModel?.trim() || "scribe_v3";
      return {
        providerLabel: "ElevenLabs",
        transportLabel: "HTTP",
        modelLabel: model,
        badgeText: `STT: ElevenLabs HTTP · ${model}`,
        isReady: Boolean(settings.hasElevenlabsKey),
        isStreaming: false,
      };
    }
    case "elevenlabs_wss": {
      const model =
        settings.elevenlabsRealtimeModel?.trim() || "scribe_v3_live";
      return {
        providerLabel: "ElevenLabs",
        transportLabel: "WSS",
        modelLabel: model,
        badgeText: `STT: ElevenLabs WSS · ${model}`,
        isReady: Boolean(settings.hasElevenlabsKey),
        isStreaming: true,
      };
    }
    case "google_chirp_http": {
      const model = settings.googleCloudModel?.trim() || "chirp_2";
      return {
        providerLabel: "Google Chirp",
        transportLabel: "REST",
        modelLabel: model,
        badgeText: `STT: Google Chirp REST · ${model}`,
        isReady: Boolean(settings.hasGoogleCredentials),
        isStreaming: false,
      };
    }
    case "google_chirp_grpc": {
      const model = settings.googleCloudModel?.trim() || "chirp_2";
      return {
        providerLabel: "Google Chirp",
        transportLabel: "gRPC",
        modelLabel: model,
        badgeText: `STT: Google Chirp gRPC · ${model}`,
        isReady: Boolean(settings.hasGoogleCredentials),
        isStreaming: true,
      };
    }
    case "ai_provider":
    default: {
      const activeAiModel = translationSummary?.modelLabel || "gemini-2.5-flash";
      return {
        providerLabel: "AI Langsung",
        transportLabel: "Multimodal",
        modelLabel: activeAiModel,
        badgeText: `STT: AI Langsung · ${activeAiModel}`,
        isReady: Boolean(translationSummary?.isReady),
        isStreaming: false,
      };
    }
  }
}
