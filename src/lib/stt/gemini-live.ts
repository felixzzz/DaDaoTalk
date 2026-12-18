import type { TranslationDirection } from "@/db/schema";

export const DEFAULT_GEMINI_LIVE_MODEL =
  "gemini-2.5-flash-native-audio-preview-12-2025";

export const GEMINI_LIVE_MODELS = [
  "gemini-2.5-flash-native-audio-preview-12-2025",
  "gemini-3.1-flash-live-preview",
] as const;

export const GEMINI_LIVE_WS_BASE =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained";

export const GEMINI_LIVE_SESSION_ROTATE_MS = 4 * 60 * 1000;

const MAX_GLOSSARY_HINT_CHARS = 600;
const CJK_END_RE = /[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]$/;
const CJK_START_RE = /^[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/;
const PUNCTUATION_START_RE = /^[,.;:!?%)}\]"'，。、？！：；」]/;

export function normalizeGeminiLiveModelName(model?: string): string {
  const cleaned = (model ?? "").replace(/^models\//i, "").trim();
  return cleaned || DEFAULT_GEMINI_LIVE_MODEL;
}

export function supportsProactiveAudio(model?: string): boolean {
  return /gemini-2\.5-flash-native-audio/i.test(
    normalizeGeminiLiveModelName(model)
  );
}

export function buildGeminiLiveWsUrl(token: string): string {
  return `${GEMINI_LIVE_WS_BASE}?access_token=${encodeURIComponent(token.trim())}`;
}

export function buildGeminiLiveSystemInstruction(
  direction: TranslationDirection,
  glossaryHints?: string[]
): string {
  const langFocus =
    direction === "id-to-zh"
      ? "Bahasa Indonesia"
      : direction === "zh-to-id"
        ? "Traditional Chinese (繁體中文 / Mandarin)"
        : "Bahasa Indonesia and Traditional Chinese (繁體中文 / Mandarin)";

  const parts = [
    `You are a silent live speech-transcription listener for ${langFocus}.`,
    "Do NOT speak, reply, greet, explain, or hold a conversation. Stay completely silent and let the system capture accurate input audio transcription.",
  ];

  if (Array.isArray(glossaryHints) && glossaryHints.length > 0) {
    const picked: string[] = [];
    let total = 0;
    for (const raw of glossaryHints) {
      const term = raw.trim().replace(/\s+/g, " ");
      if (!term) continue;
      const sep = picked.length > 0 ? ", " : "";
      if (total + sep.length + term.length > MAX_GLOSSARY_HINT_CHARS) break;
      picked.push(term);
      total += sep.length + term.length;
    }
    if (picked.length > 0) {
      parts.push(
        `Domain vocabulary & proper nouns to recognize accurately when spoken: ${picked.join(", ")}.`
      );
    }
  }

  return parts.join(" ");
}

export function buildGeminiLiveSetupMessage(options: {
  model?: string;
  direction: TranslationDirection;
  glossaryHints?: string[];
}): Record<string, unknown> {
  const modelId = normalizeGeminiLiveModelName(options.model);
  const setup: Record<string, unknown> = {
    model: `models/${modelId}`,
    generationConfig: {
      responseModalities: ["AUDIO"],
      temperature: 0.1,
    },
    systemInstruction: {
      parts: [
        {
          text: buildGeminiLiveSystemInstruction(
            options.direction,
            options.glossaryHints
          ),
        },
      ],
    },
    inputAudioTranscription: {},
    contextWindowCompression: {
      slidingWindow: {},
    },
    realtimeInputConfig: {
      automaticActivityDetection: {
        disabled: false,
        silenceDurationMs: 700,
      },
    },
  };

  if (supportsProactiveAudio(modelId)) {
    setup.proactivity = { proactiveAudio: true };
  }

  return { setup };
}

export function appendGeminiTranscriptionChunk(
  current: string,
  incoming: string
): string {
  if (!incoming) return current;
  if (!current) return incoming.replace(/^\s+/, "");

  const hasBoundarySpace = /\s$/.test(current) || /^\s/.test(incoming);
  if (!hasBoundarySpace) {
    return `${current}${incoming}`;
  }

  const curTrim = current.replace(/\s+$/, "");
  const incTrim = incoming.replace(/^\s+/, "");
  if (!curTrim) return incTrim;
  if (!incTrim) return current;

  if (CJK_END_RE.test(curTrim) && CJK_START_RE.test(incTrim)) {
    return `${curTrim}${incTrim}`;
  }
  if (PUNCTUATION_START_RE.test(incTrim)) {
    return `${curTrim}${incTrim}`;
  }

  return `${curTrim} ${incTrim}`;
}

export interface ParsedGeminiLiveEvent {
  setupComplete: boolean;
  inputTranscriptText?: string;
  inputTranscriptFinished: boolean;
  turnComplete: boolean;
  generationComplete: boolean;
  interrupted: boolean;
  goAwayTimeLeft?: string;
  errorMessage?: string;
}

export function parseGeminiLivePayload(
  rawJson: Record<string, unknown>
): ParsedGeminiLiveEvent {
  const errObj = rawJson.error as { message?: unknown } | undefined;
  const errorMessage =
    typeof errObj?.message === "string"
      ? errObj.message
      : typeof rawJson.error === "string"
        ? rawJson.error
        : undefined;

  const setupComplete = Boolean(
    rawJson.setupComplete ?? rawJson.setup_complete
  );

  const serverContent = (rawJson.serverContent ?? rawJson.server_content) as
    | Record<string, unknown>
    | undefined;

  const inputTranscription = (serverContent?.inputTranscription ??
    serverContent?.input_transcription) as Record<string, unknown> | undefined;

  const inputTranscriptText =
    typeof inputTranscription?.text === "string"
      ? inputTranscription.text
      : undefined;

  const inputTranscriptFinished = Boolean(inputTranscription?.finished);
  const turnComplete = Boolean(
    serverContent?.turnComplete ?? serverContent?.turn_complete
  );
  const generationComplete = Boolean(
    serverContent?.generationComplete ?? serverContent?.generation_complete
  );
  const interrupted = Boolean(serverContent?.interrupted);

  const goAway = (rawJson.goAway ?? rawJson.go_away) as
    | Record<string, unknown>
    | undefined;
  const timeLeft = goAway?.timeLeft ?? goAway?.time_left;
  const goAwayTimeLeft = typeof timeLeft === "string" ? timeLeft : undefined;

  return {
    setupComplete,
    inputTranscriptText,
    inputTranscriptFinished,
    turnComplete,
    generationComplete,
    interrupted,
    goAwayTimeLeft,
    errorMessage,
  };
}
