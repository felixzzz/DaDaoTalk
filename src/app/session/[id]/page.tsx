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
  Loader2,
  PlayCircle,
  QrCode,
  StopCircle,
  X,
} from "lucide-react";
import type { SessionStatus, TranslationDirection } from "@/db/schema";
import {
  AudioCaptureEngine,
  type AudioLevels,
  type AudioSourceMode,
} from "@/lib/audio/capture-engine";
import { blobToBase64 } from "@/lib/audio/wav-encoder";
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

interface PublicSettings {
  aiProvider: "gemini" | "openrouter" | "nvidia";
  geminiModel: string;
  openrouterModel: string;
  nvidiaModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  hasNvidiaKey: boolean;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
  vadRmsThreshold?: number;
}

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

  // Refs for audio engine & sequential chunk queue
  const engineRef = useRef<AudioCaptureEngine | null>(null);
  const chunkQueueRef = useRef<Blob[]>([]);
  const processingQueueRef = useRef(false);
  const directionRef = useRef<TranslationDirection>("auto");

  // Keep screen awake while operator is actively recording
  useWakeLock(isRecording);

  const handleStatusUpdate = useCallback((patch: SessionStatusUpdate) => {
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: patch.status ?? prev.status,
        direction: patch.direction ?? prev.direction,
        title: patch.title ?? prev.title,
        endedAt: patch.endedAt !== undefined ? patch.endedAt : prev.endedAt,
      };
    });
    if (patch.direction) {
      setDirection(patch.direction);
      directionRef.current = patch.direction;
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

  // Cleanup audio capture engine on unmount
  useEffect(() => {
    return () => {
      if (engineRef.current) {
        void engineRef.current.stop();
        engineRef.current = null;
      }
    };
  }, []);

  // Process audio chunks sequentially so speech order is preserved
  const drainChunkQueue = useCallback(async () => {
    if (processingQueueRef.current) return;
    processingQueueRef.current = true;
    setIsProcessingAI(true);

    try {
      while (chunkQueueRef.current.length > 0) {
        const blob = chunkQueueRef.current.shift();
        setQueueCount(chunkQueueRef.current.length);
        if (!blob) continue;

        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch(
            `/api/sessions/${encodeURIComponent(sessionId)}/audio`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64,
                mimeType: blob.type || "audio/wav",
                direction: directionRef.current,
              }),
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
  }, []);

  const handleStartRecording = async () => {
    setAudioError(null);
    setDroppedChunksCount(0);
    try {
      const engine = new AudioCaptureEngine({
        sourceMode,
        micDeviceId: selectedDeviceId || undefined,
        vadSilenceMs: settings?.vadSilenceMs ?? 900,
        vadMaxChunkMs: settings?.vadMaxChunkMs ?? 7000,
        rmsThreshold: vadRmsThreshold,
        onChunk: (blob: Blob) => {
          // Cap pending queue to max 5 chunks to prevent latency/memory buildup
          while (chunkQueueRef.current.length >= MAX_PENDING_CHUNKS) {
            chunkQueueRef.current.shift();
            setDroppedChunksCount((count) => count + 1);
          }
          chunkQueueRef.current.push(blob);
          setQueueCount(chunkQueueRef.current.length);
          void drainChunkQueue();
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
    } catch (err: unknown) {
      setIsRecording(false);
      engineRef.current = null;
      setAudioError(
        err instanceof Error
          ? err.message
          : "Gagal memulai perekaman audio. Periksa izin mikrofon atau tab."
      );
    }
  };

  const handleStopRecording = () => {
    if (engineRef.current) {
      void engineRef.current.stop();
      engineRef.current = null;
    }
    setIsRecording(false);
    setLevels({ mic: 0, tab: 0, mixed: 0 });
  };

  const handleDirectionChange = async (nextDir: TranslationDirection) => {
    setDirection(nextDir);
    directionRef.current = nextDir;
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
              <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                {session.title}
              </h1>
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
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Operator Studio · Transkrip &amp; Terjemahan Kontekstual ID ↔{" "}
              <span className="font-zh">繁體中文</span>
            </p>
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

      <QrModal
        open={qrOpen}
        roomCode={session.roomCode}
        onClose={() => setQrOpen(false)}
      />
    </div>
  );
}
