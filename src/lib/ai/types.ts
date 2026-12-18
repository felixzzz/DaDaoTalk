import type {
  ActionItem,
  AudioChannelHint,
  BilingualItem,
  DetectedLanguage,
  SessionMode,
  SpeakerProfile,
  TranslationDirection,
} from "@/db/schema";
import type { AIProviderType } from "@/lib/settings";

export interface GlossaryItemForPrompt {
  termId: string;
  termZhTw: string;
  pinyin: string;
  category: string;
  notes: string;
}

export interface ContextSegment {
  detectedLang: string;
  textId: string;
  textZhTw: string;
  speakerId?: string;
  speakerLabel?: string;
}

export interface TranscribeTranslateInput {
  audioBase64?: string;
  mimeType?: string;
  manualText?: string;
  sttTranscript?: string;
  sttDetectedLang?: string;
  sttSpeakerHint?: string;
  direction: TranslationDirection;
  mode: SessionMode;
  contextNotes?: string;
  glossary: GlossaryItemForPrompt[];
  recentSegments: ContextSegment[];
  includePinyin?: boolean;
  audioChannel?: AudioChannelHint;
  knownSpeakers?: SpeakerProfile[];
  pinnedSpeaker?: { id: string; label: string } | null;
  maxOutputTokens?: number;
}

export interface TranscribeTranslateResult {
  isSpeech: boolean;
  detectedLang: DetectedLanguage;
  sourceText: string;
  textId: string;
  textZhTw: string;
  pinyin: string;
  speakerId: string;
  speakerLabel: string;
  speakerVoiceHint: string;
}

export interface BilingualMinutesResult {
  summaryId: string;
  summaryZhTw: string;
  keyPoints: BilingualItem[];
  decisions: BilingualItem[];
  actionItems: ActionItem[];
}

export interface GenerateMinutesSegment {
  seq: number;
  textId: string;
  textZhTw: string;
  pinyin: string;
  speakerLabel?: string;
  createdAt: string;
}

export interface GenerateMinutesInput {
  title: string;
  mode: SessionMode;
  contextNotes: string;
  segments: GenerateMinutesSegment[];
  glossary: GlossaryItemForPrompt[];
}

export interface ConnectionTestResult {
  ok: boolean;
  provider: AIProviderType;
  model: string;
  message: string;
}

export interface AIProvider {
  readonly name: AIProviderType;
  readonly model: string;
  transcribeAndTranslate(
    input: TranscribeTranslateInput
  ): Promise<TranscribeTranslateResult>;
  generateMinutes(input: GenerateMinutesInput): Promise<BilingualMinutesResult>;
  testConnection(): Promise<ConnectionTestResult>;
}
