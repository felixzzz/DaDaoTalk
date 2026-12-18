"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Hash,
  Languages,
  Loader2,
  Mic,
  Pencil,
  PlayCircle,
  QrCode,
  StopCircle,
  X,
} from "lucide-react";
import type {
  AudioChannelHint,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";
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
import type { ElevenLabsRealtimeModel } from "@/lib/stt/elevenlabs-realtime";
import {
  mergeSegments,
  useSessionStream,
  type SegmentData,
  type SessionData,
  type SessionStatusUpdate,
} from "@/hooks/useSessionStream";
import { useWakeLock } from "@/hooks/useWakeLock";
import { AudioControlPanel } from "@/components/studio/AudioControlPanel";
import { TranscriptFeed } from "@/components/studio/TranscriptFeed";
import { QrModal } from "@/components/studio/QrModal";
import { ModeBadge, StatusBadge } from "@/components/StatusBadge";
import {
  formatSttSummary,
  formatTranslationSummary,
} from "@/lib/settings-display";

interface PublicSettings {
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

export default function OperatorStudioPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [initialSegments, setInitialSegments] = useState<SegmentData[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Audio capture state
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("mic");
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [isRecording, setIsRecording] = useState(false);
  const [levels, setLevels] = useState<AudioLevels>({
    mic: 0,
    tab: 0,
    mixed: 0,
  });
  const [vadRmsThreshold, setVadRmsThreshold] = useState<number>(
    DEFAULT_VAD_RMS_THRESHOLD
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

  // Translation controls
  const [direction, setDirection] = useState<TranslationDirection>("auto");
  const [showPinyin, setShowPinyin] = useState(true);
  const [contextNotes, setContextNotes] = useState("");
  const [savingContext, setSavingContext] = useState(false);
  const [contextSaved, setContextSaved] = useState(false);

  // Quick text test
  const [manualText, setManualText] = useState("");
  const [testingText, setTestingText] = useState(false);

  // QR modal, room code copy & feed auto-scroll
  const [qrOpen, setQrOpen] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Inline session title edit
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);

  // Refs for audio engine & sequential chunk queue
  const engineRef = useRef<AudioCaptureEngine | null>(null);
  const realtimeSessionRef = useRef<RealtimeSttSession | null>(null);
  const coalescerRef = useRef<TranscriptCoalescer | null>(null);
  const chunkQueueRef = useRef<StudioQueueItem[]>([]);
  const processingQueueRef = useRef(false);
  const directionRef = useRef<TranslationDirection>("auto");
  const showPinyinRef = useRef(true);

  // Keep screen awake while operator is actively recording
  useWakeLock(isRecording);

  const handleStatusUpdate = useCallback((patch: SessionStatusUpdate) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: patch.status ?? prev.status,
        mode: patch.mode ?? prev.mode,
        direction: patch.direction ?? prev.direction,
        title: patch.title ?? prev.title,
        contextNotes:
          patch.contextNotes !== undefined
            ? patch.contextNotes
            : prev.contextNotes,
        endedAt: patch.endedAt !== undefined ? patch.endedAt : prev.endedAt,
      };
    });
    if (patch.direction) {
      setDirection(patch.direction);
      directionRef.current = patch.direction;
    }
    if (patch.contextNotes !== undefined) {
      setContextNotes(patch.contextNotes);
    }
  }, []);

  const { segments, setSegments, connected: sseConnected } = useSessionStream({
    sessionId,
    initialSegments,
    enabled: Boolean(sessionId && !loading && !loadError),
    onStatusUpdate: handleStatusUpdate,
  });

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    showPinyinRef.current = showPinyin;
  }, [showPinyin]);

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

  // Initial data fetch: session + settings
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      fetch(`/api/sessions/${encodeURIComponent(sessionId)}`).then(
        async (res) => {
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || "Sesi tidak ditemukan.");
          }
          return res.json();
        }
      ),
      fetch("/api/settings")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([sessionRes, settingsRes]) => {
        if (!active) return;
        const s: SessionData = sessionRes.session;
        setSession(s);
        setDirection(s.direction);
        directionRef.current = s.direction;
        setContextNotes(s.contextNotes ?? "");
        setSourceMode(s.mode === "meeting" ? "mixed" : "mic");

        const loadedSegments: SegmentData[] = Array.isArray(sessionRes.segments)
          ? sessionRes.segments
          : [];
        setInitialSegments(loadedSegments);

        if (settingsRes) {
          setSettings(settingsRes);
          setVadRmsThreshold(
            typeof settingsRes.vadRmsThreshold === "number"
              ? settingsRes.vadRmsThreshold
              : DEFAULT_VAD_RMS_THRESHOLD
          );
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Gagal memuat sesi."
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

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
            setSegments((prev) => mergeSegments(prev, [data.segment]));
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
  }, [sessionId, setSegments]);

  const handleVadThresholdChange = useCallback((rmsThreshold: number) => {
    setVadRmsThreshold(rmsThreshold);
    engineRef.current?.updateVadConfig({ rmsThreshold });
    realtimeSessionRef.current?.updateVadThreshold(rmsThreshold);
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
        setIsRecording(false);
      },
    });

    engineRef.current = engine;
    await engine.start();
    setIsRecording(true);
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

  const handleStartRecording = async () => {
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
            setIsRecording(false);
          },
        });

        engineRef.current = engine;
        await engine.start();
        setIsRecording(true);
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
      setStreamingStatus("idle");
      setIsRecording(false);
      setAudioError(
        err instanceof Error
          ? err.message
          : "Gagal memulai perekaman audio. Periksa izin mikrofon atau tab."
      );
    }
  };

  const handleStopRecording = () => {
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
    setStreamingStatus("idle");
    setPartialTranscript("");
    setPartialLang(undefined);
    setIsRecording(false);
    setLevels({ mic: 0, tab: 0, mixed: 0 });
  };

  const handleDirectionChange = async (nextDir: TranslationDirection) => {
    setDirection(nextDir);
    directionRef.current = nextDir;
    realtimeSessionRef.current?.updateDirection(nextDir);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ direction: nextDir }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // Keep local selection
    }
  };

  const handleSaveContext = async () => {
    setSavingContext(true);
    setContextSaved(false);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contextNotes }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
        setContextSaved(true);
        setTimeout(() => setContextSaved(false), 2500);
      }
    } finally {
      setSavingContext(false);
    }
  };

  const handleToggleSessionStatus = async () => {
    if (!session) return;
    const nextStatus: SessionStatus =
      session.status === "live" ? "ended" : "live";
    if (nextStatus === "ended" && isRecording) {
      handleStopRecording();
    }
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // ignore
    }
  };

  const handleManualTextTest = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed || testingText) return;
    setTestingText(true);
    setAudioError(null);

    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/audio`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            manualText: trimmed,
            direction: directionRef.current,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAudioError(data.error || "Gagal menerjemahkan teks uji.");
        return;
      }
      if (!data.skipped && data.segment) {
        setSegments((prev) => mergeSegments(prev, [data.segment]));
      }
      setManualText("");
    } catch (err: unknown) {
      setAudioError(
        err instanceof Error ? err.message : "Gagal menghubungi server AI."
      );
    } finally {
      setTestingText(false);
    }
  };

  const handleSaveEdit = async (
    segmentId: string,
    draft: { textId: string; textZhTw: string; pinyin: string }
  ) => {
    const res = await fetch(
      `/api/sessions/${encodeURIComponent(sessionId)}/segments/${encodeURIComponent(segmentId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      }
    );
    if (res.ok) {
      const data = await res.json();
      if (data.segment) {
        setSegments((prev) =>
          prev.map((s) => (s.id === data.segment.id ? data.segment : s))
        );
      }
    }
  };

  const handleDeleteSegment = async (segmentId: string) => {
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/segments/${encodeURIComponent(segmentId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setSegments((prev) => prev.filter((s) => s.id !== segmentId));
      }
    } catch {
      // ignore
    }
  };

  const handleStartEditTitle = () => {
    if (!session) return;
    setTitleDraft(session.title);
    setIsEditingTitle(true);
  };

  const handleSaveTitle = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!session) return;
    const trimmed = titleDraft.trim();
    if (!trimmed) return;
    if (trimmed === session.title) {
      setIsEditingTitle(false);
      return;
    }
    setSavingTitle(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: trimmed }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
        setIsEditingTitle(false);
      }
    } catch {
      // keep editing state on network error
    } finally {
      setSavingTitle(false);
    }
  };

  const handleCopyRoomCode = async () => {
    if (!session?.roomCode || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const sttSummary = formatSttSummary(settings);
  const translationSummary = formatTranslationSummary(settings);

  const missingApiKey =
    settings !== null &&
    ((settings.aiProvider === "gemini" && !settings.hasGeminiKey) ||
      (settings.aiProvider === "openrouter" && !settings.hasOpenrouterKey) ||
      (settings.aiProvider === "nvidia" && !settings.hasNvidiaKey));

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="space-y-3 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#c96a22]" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Memuat Operator Studio...
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            Sesi Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {loadError}
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
      {/* Studio Command Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-start gap-3 sm:items-center">
          <Link
            href="/"
            className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            title="Kembali ke Dashboard"
            aria-label="Kembali ke Dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {isEditingTitle ? (
                <form
                  onSubmit={(e) => void handleSaveTitle(e)}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    maxLength={200}
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setIsEditingTitle(false);
                    }}
                    aria-label="Judul sesi"
                    className="w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-sm font-semibold text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-50 sm:w-72"
                  />
                  <button
                    type="submit"
                    disabled={savingTitle || !titleDraft.trim()}
                    title="Simpan judul"
                    aria-label="Simpan judul"
                    className="inline-flex items-center justify-center rounded-lg bg-[#c96a22] p-1.5 text-white transition-colors hover:bg-[#b35a17] disabled:opacity-50 cursor-pointer"
                  >
                    {savingTitle ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingTitle(false)}
                    disabled={savingTitle}
                    title="Batal"
                    aria-label="Batal ubah judul"
                    className="inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex min-w-0 items-center gap-1.5">
                  <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                    {session.title}
                  </h1>
                  <button
                    type="button"
                    onClick={handleStartEditTitle}
                    title="Ubah judul sesi"
                    aria-label="Ubah judul sesi"
                    className="shrink-0 rounded-lg p-1 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-[#c96a22] dark:hover:text-[#e08238] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <StatusBadge status={session.status} />
              <ModeBadge mode={session.mode} />
              <button
                type="button"
                onClick={() => void handleCopyRoomCode()}
                title="Salin kode ruangan"
                className="font-mono-code inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-[var(--border-strong)] dark:text-zinc-300 cursor-pointer"
              >
                <Hash className="h-3 w-3 text-zinc-400" />
                <span>{session.roomCode}</span>
                {copiedCode ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3 text-zinc-400" />
                )}
              </button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                Operator Studio · Transkrip &amp; Terjemahan Kontekstual ID ↔{" "}
                <span className="font-zh">繁體中文</span>
              </span>
              {sttSummary && (
                <Link
                  href="/settings?tab=stt"
                  title={
                    sttSummary.isReady
                      ? `Mesin STT aktif (${sttSummary.transportLabel}) — klik untuk ubah`
                      : "Kredensial STT belum lengkap — klik untuk atur"
                  }
                  className={`font-mono-code inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85 ${
                    sttSummary.isReady
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <Mic className="h-3 w-3 shrink-0" />
                  <span>{sttSummary.badgeText}</span>
                </Link>
              )}
              {translationSummary && (
                <Link
                  href="/settings?tab=ai"
                  title={
                    translationSummary.isReady
                      ? "Model AI Terjemahan aktif — klik untuk ubah"
                      : "API Key AI Terjemahan belum diisi — klik untuk atur"
                  }
                  className={`font-mono-code inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-opacity hover:opacity-85 ${
                    translationSummary.isReady
                      ? "border-[#c96a22]/25 bg-[#c96a22]/10 text-[#b35a17] dark:border-[#e08238]/30 dark:bg-[#e08238]/15 dark:text-[#e08238]"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <Languages className="h-3 w-3 shrink-0" />
                  <span>{translationSummary.badgeText}</span>
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5 text-zinc-400" />
            QR Peserta
          </button>

          <a
            href={`/projector/${session.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#e08238] dark:text-[#c96a22]" />
            Layar Proyektor
          </a>

          <button
            type="button"
            onClick={() => void handleToggleSessionStatus()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
              session.status === "live"
                ? "border-rose-500/25 bg-[var(--bg-surface)] text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
                : "border-emerald-500/25 bg-[var(--bg-surface)] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
            }`}
          >
            {session.status === "live" ? (
              <>
                <StopCircle className="h-3.5 w-3.5" />
                Akhiri Sesi
              </>
            ) : (
              <>
                <PlayCircle className="h-3.5 w-3.5" />
                Aktifkan Lagi
              </>
            )}
          </button>

          <Link
            href={`/session/${session.id}/minutes`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#c96a22] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#b35a17] cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" />
            Notulensi
          </Link>
        </div>
      </div>

      {/* Warning banner if API key missing */}
      {missingApiKey && (
        <div className="flex flex-col justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 sm:flex-row sm:items-center sm:text-sm">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
            <span>
              API Key untuk provider aktif (
              <strong>
                {settings?.aiProvider === "openrouter"
                  ? "OpenRouter"
                  : settings?.aiProvider === "nvidia"
                    ? "NVIDIA NIM"
                    : "Google Gemini"}
              </strong>
              ) belum dikonfigurasi. Terjemahan AI tidak akan berjalan sebelum
              diisi.
            </span>
          </div>
          <Link
            href="/settings"
            className="shrink-0 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
          >
            Buka Pengaturan
          </Link>
        </div>
      )}

      {/* Non-blocking gRPC fallback notice */}
      {sttFallbackNotice && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 sm:text-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
            <span>{sttFallbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSttFallbackNotice(null)}
            className="text-[#c96a22] hover:opacity-75 cursor-pointer"
            aria-label="Tutup pemberitahuan fallback"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error banner */}
      {audioError && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 sm:text-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{audioError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAudioError(null)}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            aria-label="Tutup pesan galat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <AudioControlPanel
          sourceMode={sourceMode}
          onSourceModeChange={setSourceMode}
          micDevices={micDevices}
          selectedDeviceId={selectedDeviceId}
          onSelectDevice={setSelectedDeviceId}
          onRefreshDevices={() => void refreshDevices()}
          isRecording={isRecording}
          streamingStatus={streamingStatus}
          onStartRecording={() => void handleStartRecording()}
          onStopRecording={handleStopRecording}
          levels={levels}
          vadRmsThreshold={vadRmsThreshold}
          onVadThresholdChange={handleVadThresholdChange}
          isProcessingAI={isProcessingAI}
          queueCount={queueCount}
          droppedChunksCount={droppedChunksCount}
          onDismissDroppedWarning={() => setDroppedChunksCount(0)}
          direction={direction}
          onDirectionChange={(dir) => void handleDirectionChange(dir)}
          showPinyin={showPinyin}
          onTogglePinyin={() => setShowPinyin((v) => !v)}
          contextNotes={contextNotes}
          onContextNotesChange={setContextNotes}
          onSaveContext={() => void handleSaveContext()}
          savingContext={savingContext}
          contextSaved={contextSaved}
          manualText={manualText}
          onManualTextChange={setManualText}
          onManualTextSubmit={(e) => void handleManualTextTest(e)}
          testingText={testingText}
        />

        <div className="space-y-4 lg:col-span-8">
          {isRecording &&
            (partialTranscript || streamingStatus === "sleeping") && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider">
                    {streamingStatus === "sleeping"
                      ? "Auto-Sleep Aktif (0 kredit)"
                      : "Mendengarkan (Live STT)"}
                  </span>
                  {partialLang && (
                    <span className="font-mono-code rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px]">
                      {partialLang}
                    </span>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                  {partialTranscript || (
                    <span className="text-zinc-400 dark:text-zinc-500">
                      Menunggu suara pembicara...
                    </span>
                  )}
                </p>
              </div>
            )}

          <TranscriptFeed
            segments={segments}
            showPinyin={showPinyin}
            sseConnected={sseConnected}
            autoScroll={autoScroll}
            onAutoScrollChange={setAutoScroll}
            onSaveEdit={handleSaveEdit}
            onDeleteSegment={handleDeleteSegment}
          />
        </div>
      </div>

      <QrModal
        open={qrOpen}
        roomCode={session.roomCode}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
