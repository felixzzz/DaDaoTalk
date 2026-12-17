"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ExternalLink,
  FileText,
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

  // QR modal & feed auto-scroll
  const [qrOpen, setQrOpen] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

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

  const missingApiKey =
    settings !== null &&
    ((settings.aiProvider === "gemini" && !settings.hasGeminiKey) ||
      (settings.aiProvider === "openrouter" && !settings.hasOpenrouterKey) ||
      (settings.aiProvider === "nvidia" && !settings.hasNvidiaKey));

  if (loading) {
    return (
      <div className="min-h-[70vh] bg-[#fafafa] flex items-center justify-center p-8">
        <div className="text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-amber-600 mx-auto" />
          <p className="text-sm text-zinc-500">Memuat Operator Studio...</p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="min-h-[70vh] bg-[#fafafa] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-zinc-200/80 p-6 text-center space-y-4 shadow-xs">
          <h1 className="text-lg font-semibold text-zinc-900">
            Sesi Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-500">{loadError}</p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#fafafa]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Top Action Bar */}
        <div className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Link
              href="/"
              className="p-2 rounded-lg border border-zinc-200/80 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 shrink-0 transition"
              title="Kembali ke Dashboard"
              aria-label="Kembali ke Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-semibold text-zinc-900 truncate tracking-tight">
                  {session.title}
                </h1>
                {session.status === "live" ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    LIVE
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-600 border border-zinc-200/80">
                    SELESAI
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 text-zinc-600">
                  {session.mode === "mimbar"
                    ? "Mimbar / Ceramah"
                    : "Meeting Online"}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-zinc-50 text-zinc-700 border border-zinc-200/80">
                  Kode: {session.roomCode}
                </span>
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                Operator Studio · Transkrip & Terjemahan Kontekstual ID ↔
                繁體中文
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white text-zinc-700 hover:bg-zinc-50 border border-zinc-200/80 transition"
            >
              <QrCode className="w-3.5 h-3.5 text-zinc-500" />
              QR Peserta
            </button>

            <a
              href={`/projector/${session.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
              Layar Proyektor
            </a>

            <button
              type="button"
              onClick={() => void handleToggleSessionStatus()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition ${
                session.status === "live"
                  ? "bg-white text-rose-600 border-rose-200/80 hover:bg-rose-50"
                  : "bg-white text-emerald-700 border-emerald-200/80 hover:bg-emerald-50"
              }`}
            >
              {session.status === "live" ? (
                <>
                  <StopCircle className="w-3.5 h-3.5" />
                  Akhiri Sesi
                </>
              ) : (
                <>
                  <PlayCircle className="w-3.5 h-3.5" />
                  Aktifkan Lagi
                </>
              )}
            </button>

            <Link
              href={`/session/${session.id}/minutes`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 transition"
            >
              <FileText className="w-3.5 h-3.5" />
              Notulensi
            </Link>
          </div>
        </div>

        {/* Warning banner if API key missing */}
        {missingApiKey && (
          <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-amber-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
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
              className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition"
            >
              Buka Pengaturan
            </Link>
          </div>
        )}

        {/* Error banner */}
        {audioError && (
          <div className="rounded-xl bg-rose-50/90 border border-rose-200/80 px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{audioError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAudioError(null)}
              className="text-rose-500 hover:text-rose-700"
              aria-label="Tutup pesan galat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main 2-Column Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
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
    </div>
  );
}
