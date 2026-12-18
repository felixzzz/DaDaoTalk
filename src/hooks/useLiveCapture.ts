"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { AudioChannelHint, TranslationDirection } from "@/db/schema";
import {
  AudioCaptureEngine,
  type AudioChunkMeta,
  type AudioLevels,
  type AudioSourceMode,
} from "@/lib/audio/capture-engine";
import {
  RealtimeSttSession,
  type RealtimeConnectionStatus,
} from "@/lib/audio/realtime-stt-session";
import { TranscriptCoalescer } from "@/lib/audio/transcript-coalescer";
import { blobToBase64 } from "@/lib/audio/wav-encoder";
import type { PublicSettings } from "@/lib/public-settings";
import type { SegmentData } from "@/hooks/useSessionStream";

type StudioQueueItem =
  | { kind: "audio"; blob: Blob; audioChannel: AudioChannelHint }
  | {
      kind: "stt";
      text: string;
      languageCode?: string;
      speakerHint?: string;
      audioChannel: AudioChannelHint;
      sttSource: string;
    };

const MAX_PENDING_CHUNKS = 5;
const DEFAULT_VAD_RMS_THRESHOLD = 0.015;

export interface UseLiveCaptureOptions {
  sessionId: string;
  settings: PublicSettings | null;
  initialDirection: TranslationDirection;
  defaultSourceMode: AudioSourceMode;
  onSegment: (segment: SegmentData) => void;
  onStreamsChanged?: (streams: MediaStream[]) => void;
}

export interface UseLiveCaptureResult {
  sourceMode: AudioSourceMode;
  setSourceMode: (m: AudioSourceMode) => void;
  micDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  setSelectedDeviceId: (id: string) => void;
  refreshDevices: () => Promise<void>;
  isRecording: boolean;
  levels: AudioLevels;
  vadRmsThreshold: number;
  setVadThreshold: (n: number) => void;
  audioError: string | null;
  setAudioError: (v: string | null) => void;
  queueCount: number;
  droppedChunksCount: number;
  resetDroppedChunks: () => void;
  isProcessingAI: boolean;
  streamingStatus: RealtimeConnectionStatus;
  partialTranscript: string;
  partialLang?: string;
  sttFallbackNotice: string | null;
  dismissFallbackNotice: () => void;
  direction: TranslationDirection;
  setDirection: (d: TranslationDirection) => void;
  showPinyin: boolean;
  setShowPinyin: Dispatch<SetStateAction<boolean>>;
  start: () => Promise<void>;
  stop: () => void;
  getActiveStreams: () => MediaStream[];
}

export function useLiveCapture({
  sessionId,
  settings,
  initialDirection,
  defaultSourceMode,
  onSegment,
  onStreamsChanged,
}: UseLiveCaptureOptions): UseLiveCaptureResult {
  const [sourceMode, setSourceMode] =
    useState<AudioSourceMode>(defaultSourceMode);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [isRecording, setIsRecording] = useState(false);
  const [levels, setLevels] = useState<AudioLevels>({
    mic: 0,
    tab: 0,
    mixed: 0,
  });
  const [vadRmsThreshold, setVadRmsThreshold] = useState<number>(
    typeof settings?.vadRmsThreshold === "number"
      ? settings.vadRmsThreshold
      : DEFAULT_VAD_RMS_THRESHOLD
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const [droppedChunksCount, setDroppedChunksCount] = useState(0);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [streamingStatus, setStreamingStatus] =
    useState<RealtimeConnectionStatus>("idle");
  const [partialTranscript, setPartialTranscript] = useState("");
  const [partialLang, setPartialLang] = useState<string | undefined>(undefined);
  const [sttFallbackNotice, setSttFallbackNotice] = useState<string | null>(
    null
  );
  const [direction, setDirectionState] =
    useState<TranslationDirection>(initialDirection);
  const [showPinyin, setShowPinyin] = useState(true);

  const engineRef = useRef<AudioCaptureEngine | null>(null);
  const realtimeSessionRef = useRef<RealtimeSttSession | null>(null);
  const coalescerRef = useRef<TranscriptCoalescer | null>(null);
  const chunkQueueRef = useRef<StudioQueueItem[]>([]);
  const processingQueueRef = useRef(false);
  const directionRef = useRef<TranslationDirection>(initialDirection);
  const showPinyinRef = useRef(true);
  const isRecordingRef = useRef(false);
  const onSegmentRef = useRef(onSegment);
  const onStreamsChangedRef = useRef(onStreamsChanged);

  useEffect(() => {
    onSegmentRef.current = onSegment;
  }, [onSegment]);

  useEffect(() => {
    onStreamsChangedRef.current = onStreamsChanged;
  }, [onStreamsChanged]);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    showPinyinRef.current = showPinyin;
  }, [showPinyin]);

  // Sync vadRmsThreshold when settings?.vadRmsThreshold arrives after initial load
  useEffect(() => {
    if (typeof settings?.vadRmsThreshold === "number") {
      setVadRmsThreshold(settings.vadRmsThreshold);
      engineRef.current?.updateVadConfig({
        rmsThreshold: settings.vadRmsThreshold,
      });
      realtimeSessionRef.current?.updateVadThreshold(settings.vadRmsThreshold);
    }
  }, [settings?.vadRmsThreshold]);

  // Sync direction when initialDirection changes
  useEffect(() => {
    setDirectionState(initialDirection);
    directionRef.current = initialDirection;
    realtimeSessionRef.current?.updateDirection(initialDirection);
  }, [initialDirection]);

  // Sync sourceMode when defaultSourceMode changes (before recording starts)
  useEffect(() => {
    if (!isRecordingRef.current) {
      setSourceMode(defaultSourceMode);
    }
  }, [defaultSourceMode]);

  const setDirection = useCallback((nextDir: TranslationDirection) => {
    setDirectionState(nextDir);
    directionRef.current = nextDir;
    realtimeSessionRef.current?.updateDirection(nextDir);
  }, []);

  // Enumerate microphone devices
  const refreshDevices = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.enumerateDevices
    ) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === "audioinput");
      setMicDevices(audioInputs);
      if (audioInputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(audioInputs[0].deviceId);
      }
    } catch {
      // Ignore permission error before mic is requested
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  // Cleanup audio capture engine & realtime session on unmount
  useEffect(() => {
    return () => {
      if (coalescerRef.current) {
        coalescerRef.current.clear();
        coalescerRef.current = null;
      }
      if (realtimeSessionRef.current) {
        void realtimeSessionRef.current.stop();
        realtimeSessionRef.current = null;
      }
      if (engineRef.current) {
        void engineRef.current.stop();
        engineRef.current = null;
      }
    };
  }, []);

  // Process audio chunks & committed STT transcripts sequentially so speech order is preserved
  const drainChunkQueue = useCallback(async () => {
    if (processingQueueRef.current) return;
    processingQueueRef.current = true;
    setIsProcessingAI(true);

    try {
      while (chunkQueueRef.current.length > 0) {
        const item = chunkQueueRef.current.shift();
        setQueueCount(chunkQueueRef.current.length);
        if (!item) continue;

        try {
          const payload: Record<string, unknown> = {
            direction: directionRef.current,
            audioChannel: item.audioChannel,
            includePinyin: showPinyinRef.current,
          };

          if (item.kind === "audio") {
            const audioBase64 = await blobToBase64(item.blob);
            payload.audioBase64 = audioBase64;
            payload.mimeType = item.blob.type || "audio/wav";
          } else {
            payload.sttTranscript = item.text;
            if (item.languageCode) payload.sttDetectedLang = item.languageCode;
            if (item.speakerHint) payload.sttSpeakerHint = item.speakerHint;
            payload.sttSource = item.sttSource;
          }

          const res = await fetch(
            `/api/sessions/${encodeURIComponent(sessionId)}/audio`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            setAudioError(
              data.error || "Gagal memproses terjemahan audio AI."
            );
            continue;
          }

          if (!data.skipped && data.segment) {
            onSegmentRef.current(data.segment as SegmentData);
          }
        } catch (err: unknown) {
          setAudioError(
            err instanceof Error
              ? err.message
              : "Terjadi kesalahan jaringan saat mengirim audio."
          );
        }
      }
    } finally {
      processingQueueRef.current = false;
      setIsProcessingAI(false);
      setQueueCount(chunkQueueRef.current.length);
    }
  }, [sessionId]);

  const setVadThreshold = useCallback((rmsThreshold: number) => {
    setVadRmsThreshold(rmsThreshold);
    engineRef.current?.updateVadConfig({ rmsThreshold });
    realtimeSessionRef.current?.updateVadThreshold(rmsThreshold);
  }, []);

  const resetDroppedChunks = useCallback(() => {
    setDroppedChunksCount(0);
  }, []);

  const dismissFallbackNotice = useCallback(() => {
    setSttFallbackNotice(null);
  }, []);

  const enqueueItem = useCallback(
    (item: StudioQueueItem) => {
      while (chunkQueueRef.current.length >= MAX_PENDING_CHUNKS) {
        chunkQueueRef.current.shift();
        setDroppedChunksCount((count) => count + 1);
      }
      chunkQueueRef.current.push(item);
      setQueueCount(chunkQueueRef.current.length);
      void drainChunkQueue();
    },
    [drainChunkQueue]
  );

  const startHttpChunkCapture = useCallback(async () => {
    const engine = new AudioCaptureEngine({
      sourceMode,
      micDeviceId: selectedDeviceId || undefined,
      vadSilenceMs: settings?.vadSilenceMs ?? 900,
      vadMaxChunkMs: settings?.vadMaxChunkMs ?? 7000,
      rmsThreshold: vadRmsThreshold,
      onChunk: (blob: Blob, meta: AudioChunkMeta) => {
        enqueueItem({
          kind: "audio",
          blob,
          audioChannel: meta.audioChannel,
        });
      },
      onLevel: (lvl: AudioLevels) => {
        setLevels(lvl);
      },
      onError: (msg: string) => {
        setAudioError(msg);
        isRecordingRef.current = false;
        setIsRecording(false);
        onStreamsChangedRef.current?.([]);
      },
    });

    engineRef.current = engine;
    await engine.start();
    isRecordingRef.current = true;
    setIsRecording(true);
    onStreamsChangedRef.current?.(engine.getActiveStreams());
    void refreshDevices();
  }, [
    enqueueItem,
    refreshDevices,
    selectedDeviceId,
    settings?.vadMaxChunkMs,
    settings?.vadSilenceMs,
    sourceMode,
    vadRmsThreshold,
  ]);

  const start = useCallback(async () => {
    setAudioError(null);
    setSttFallbackNotice(null);
    setDroppedChunksCount(0);
    setPartialTranscript("");
    setPartialLang(undefined);

    try {
      const mode = settings?.sttProvider ?? "ai_provider";
      if (
        mode === "elevenlabs_wss" ||
        mode === "google_chirp_grpc" ||
        mode === "gemini_live"
      ) {
        const coalescer = new TranscriptCoalescer({
          minChars: 45,
          minWords: 6,
          maxWaitMs: 1200,
          onFlush: (merged) => {
            enqueueItem({
              kind: "stt",
              text: merged.text,
              languageCode: merged.languageCode,
              speakerHint: merged.speakerHint,
              audioChannel: merged.audioChannel,
              sttSource: merged.sttSource,
            });
          },
        });
        coalescerRef.current = coalescer;

        const rt = new RealtimeSttSession({
          transport: mode,
          direction: directionRef.current,
          elevenlabsModel: settings?.elevenlabsRealtimeModel,
          useKeyterms: Boolean(settings?.elevenlabsUseKeyterms),
          googleChirpGrpcProxyUrl: settings?.googleChirpGrpcProxyUrl,
          googleChirpUsePhraseSet: settings?.googleChirpUsePhraseSet ?? true,
          geminiLiveModel: settings?.geminiLiveModel,
          autoSleepEnabled: settings?.sttAutoSleepEnabled ?? true,
          autoSleepSecs: settings?.sttAutoSleepSecs ?? 8,
          vadRmsThreshold,
          onStatusChange: (st) => setStreamingStatus(st),
          onPartial: (text, lang) => {
            setPartialTranscript(text);
            setPartialLang(lang);
          },
          onCommitted: (committed) => {
            setPartialTranscript("");
            coalescerRef.current?.push({
              text: committed.text,
              languageCode: committed.languageCode,
              speakerHint: committed.speakerHint,
              audioChannel: committed.audioChannel,
              sttSource: committed.sttSource,
            });
          },
          onError: (msg) => {
            setAudioError(msg);
          },
          onFallbackNeeded: (reason) => {
            setSttFallbackNotice(
              `Streaming tidak tersedia (${reason}). Beralih otomatis ke mode HTTP Chunk.`
            );
            coalescerRef.current?.clear();
            coalescerRef.current = null;
            realtimeSessionRef.current = null;
            setStreamingStatus("idle");
            if (engineRef.current) {
              void engineRef.current.stop().then(() => startHttpChunkCapture());
              engineRef.current = null;
            }
          },
        });

        realtimeSessionRef.current = rt;

        const engine = new AudioCaptureEngine({
          sourceMode,
          micDeviceId: selectedDeviceId || undefined,
          rmsThreshold: vadRmsThreshold,
          rawFrameMode: true,
          onRawFrame: (frame, sampleRate, meta) => {
            realtimeSessionRef.current?.feedFrame(frame, sampleRate, meta);
          },
          onChunk: () => {},
          onLevel: (lvl: AudioLevels) => {
            setLevels(lvl);
          },
          onError: (msg: string) => {
            setAudioError(msg);
            isRecordingRef.current = false;
            setIsRecording(false);
            onStreamsChangedRef.current?.([]);
          },
        });

        engineRef.current = engine;
        await engine.start();
        isRecordingRef.current = true;
        setIsRecording(true);
        onStreamsChangedRef.current?.(engine.getActiveStreams());
        void refreshDevices();
        await rt.start();
        return;
      }

      await startHttpChunkCapture();
    } catch (err: unknown) {
      if (realtimeSessionRef.current) {
        void realtimeSessionRef.current.stop();
        realtimeSessionRef.current = null;
      }
      if (engineRef.current) {
        void engineRef.current.stop();
        engineRef.current = null;
      }
      isRecordingRef.current = false;
      setStreamingStatus("idle");
      setIsRecording(false);
      onStreamsChangedRef.current?.([]);
      setAudioError(
        err instanceof Error
          ? err.message
          : "Gagal memulai perekaman audio. Periksa izin mikrofon atau tab."
      );
    }
  }, [
    enqueueItem,
    refreshDevices,
    selectedDeviceId,
    settings?.elevenlabsRealtimeModel,
    settings?.elevenlabsUseKeyterms,
    settings?.geminiLiveModel,
    settings?.googleChirpGrpcProxyUrl,
    settings?.googleChirpUsePhraseSet,
    settings?.sttAutoSleepEnabled,
    settings?.sttAutoSleepSecs,
    settings?.sttProvider,
    sourceMode,
    startHttpChunkCapture,
    vadRmsThreshold,
  ]);

  const stop = useCallback(() => {
    if (coalescerRef.current) {
      coalescerRef.current.flush();
      coalescerRef.current = null;
    }
    if (realtimeSessionRef.current) {
      void realtimeSessionRef.current.stop();
      realtimeSessionRef.current = null;
    }
    if (engineRef.current) {
      void engineRef.current.stop();
      engineRef.current = null;
    }
    isRecordingRef.current = false;
    setStreamingStatus("idle");
    setPartialTranscript("");
    setPartialLang(undefined);
    setIsRecording(false);
    setLevels({ mic: 0, tab: 0, mixed: 0 });
    onStreamsChangedRef.current?.([]);
  }, []);

  const getActiveStreams = useCallback((): MediaStream[] => {
    return engineRef.current ? engineRef.current.getActiveStreams() : [];
  }, []);

  return {
    sourceMode,
    setSourceMode,
    micDevices,
    selectedDeviceId,
    setSelectedDeviceId,
    refreshDevices,
    isRecording,
    levels,
    vadRmsThreshold,
    setVadThreshold,
    audioError,
    setAudioError,
    queueCount,
    droppedChunksCount,
    resetDroppedChunks,
    isProcessingAI,
    streamingStatus,
    partialTranscript,
    partialLang,
    sttFallbackNotice,
    dismissFallbackNotice,
    direction,
    setDirection,
    showPinyin,
    setShowPinyin,
    start,
    stop,
    getActiveStreams,
  };
}
