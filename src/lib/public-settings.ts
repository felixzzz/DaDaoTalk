import type { ElevenLabsRealtimeModel } from "@/lib/stt/elevenlabs-realtime";

export interface PublicSettings {
  aiProvider: "gemini" | "openrouter" | "nvidia";
  geminiModel: string;
  openrouterModel: string;
  nvidiaModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  hasNvidiaKey: boolean;
  sttProvider?:
    | "ai_provider"
    | "elevenlabs"
    | "elevenlabs_wss"
    | "google_chirp_http"
    | "google_chirp_grpc"
    | "groq_whisper"
    | "gemini_live";
  elevenlabsModel?: string;
  elevenlabsRealtimeModel?: ElevenLabsRealtimeModel;
  elevenlabsUseKeyterms?: boolean;
  hasElevenlabsKey?: boolean;
  googleCloudModel?: string;
  googleCloudLocation?: string;
  hasGoogleCredentials?: boolean;
  googleChirpGrpcProxyUrl?: string;
  googleChirpUsePhraseSet?: boolean;
  groqModel?: string;
  hasGroqKey?: boolean;
  geminiLiveModel?: string;
  sttAutoSleepEnabled?: boolean;
  sttAutoSleepSecs?: number;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
  vadRmsThreshold?: number;
}
