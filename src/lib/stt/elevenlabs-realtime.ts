export const ELEVENLABS_REALTIME_MODELS = [
  "scribe_v3_live",
  "scribe_v2_realtime",
  "scribe_v2_realtime_turbo",
  "scribe_v2_realtime_lite",
] as const;

export type ElevenLabsRealtimeModel =
  (typeof ELEVENLABS_REALTIME_MODELS)[number];

export const ELEVENLABS_REALTIME_MODEL: ElevenLabsRealtimeModel =
  "scribe_v3_live";
export const ELEVENLABS_REALTIME_WS_ENDPOINT =
  "wss://api.elevenlabs.io/v1/speech-to-text/realtime";

export type RealtimeCommitStrategy = "turn_prediction" | "vad" | "manual";

export interface RealtimeScribeUrlOptions {
  token: string;
  modelId?: ElevenLabsRealtimeModel;
  commitStrategy?: RealtimeCommitStrategy;
  languageCode?: string;
  secondaryLanguages?: string[];
  multilangMode?: boolean;
  includeTimestamps?: boolean;
  includeLanguageDetection?: boolean;
  noVerbatim?: boolean;
  filterBackgroundAudio?: boolean;
  diarize?: boolean;
  keyterms?: string[];
  vadSilenceThresholdSecs?: number;
  vadThreshold?: number;
}

export function buildRealtimeScribeWsUrl(
  options: RealtimeScribeUrlOptions
): string {
  const params = new URLSearchParams();

  const modelId = options.modelId ?? ELEVENLABS_REALTIME_MODEL;
  const isV3Live = modelId === "scribe_v3_live";
  const requestedStrategy =
    options.commitStrategy ?? (isV3Live ? "turn_prediction" : "vad");
  const effectiveStrategy =
    !isV3Live && requestedStrategy === "turn_prediction"
      ? "vad"
      : requestedStrategy;

  params.set("model_id", modelId);
  params.set("token", options.token);
  params.set("audio_format", "pcm_16000");
  params.set("commit_strategy", effectiveStrategy);
  params.set(
    "include_timestamps",
    String(options.includeTimestamps ?? true)
  );
  params.set(
    "include_language_detection",
    String(options.includeLanguageDetection ?? true)
  );
  params.set("no_verbatim", String(options.noVerbatim ?? true));

  if (isV3Live && options.multilangMode) {
    params.set("multilang_mode", "true");
  }
  if (options.filterBackgroundAudio !== undefined) {
    params.set(
      "filter_background_audio",
      String(options.filterBackgroundAudio)
    );
  }
  if (options.diarize) {
    params.set("diarize", "true");
  }
  if (options.languageCode && options.languageCode.trim()) {
    params.set("language_code", options.languageCode.trim());
  }
  if (options.secondaryLanguages && options.secondaryLanguages.length > 0) {
    for (const lang of options.secondaryLanguages) {
      const trimmed = lang.trim();
      if (trimmed) params.append("secondary_languages", trimmed);
    }
  }
  if (options.keyterms && options.keyterms.length > 0) {
    let totalChars = 0;
    let addedCount = 0;
    for (const term of options.keyterms) {
      const trimmed = term.trim();
      if (!trimmed) continue;
      const addedChars = trimmed.length + (addedCount > 0 ? 1 : 0);
      if (totalChars + addedChars > 950) break;
      params.append("keyterms", trimmed);
      totalChars += addedChars;
      addedCount += 1;
    }
  }
  if (options.vadSilenceThresholdSecs !== undefined) {
    params.set(
      "vad_silence_threshold_secs",
      String(options.vadSilenceThresholdSecs)
    );
  }
  if (options.vadThreshold !== undefined) {
    params.set("vad_threshold", String(options.vadThreshold));
  }

  return `${ELEVENLABS_REALTIME_WS_ENDPOINT}?${params.toString()}`;
}
