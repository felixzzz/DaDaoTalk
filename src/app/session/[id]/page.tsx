"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import QRCode from "qrcode";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Loader2,
  Mic,
  Monitor,
  Layers,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Send,
  Square,
  Trash2,
  Type,
  WifiOff,
  X,
  StopCircle,
  PlayCircle,
} from "lucide-react";
import type {
  DetectedLanguage,
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";
import {
  AudioCaptureEngine,
  type AudioSourceMode,
} from "@/lib/audio/capture-engine";
import { blobToBase64 } from "@/lib/audio/wav-encoder";

interface SessionData {
  id: string;
  roomCode: string;
  title: string;
  mode: SessionMode;
  direction: TranslationDirection;
  status: SessionStatus;
  contextNotes: string;
  createdAt: string;
  endedAt: string | null;
}

interface SegmentData {
  id: string;
  sessionId: string;
  seq: number;
  detectedLang: DetectedLanguage;
  sourceText: string;
  textId: string;
  textZhTw: string;
  pinyin: string;
  createdAt: string;
}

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
}

function mergeSegments(
  prev: SegmentData[],
  incoming: SegmentData[]
): SegmentData[] {
  if (incoming.length === 0) return prev;
  const map = new Map<string, SegmentData>();
  for (const item of prev) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function OperatorStudioPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [segments, setSegments] = useState<SegmentData[]>([]);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  // Audio capture state
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("mic");
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [isRecording, setIsRecording] = useState(false);
  const [levels, setLevels] = useState({ mic: 0, tab: 0, mixed: 0 });
  const [audioError, setAudioError] = useState<string | null>(null);
  const [queueCount, setQueueCount] = useState(0);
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

  // Segment inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    textId: "",
    textZhTw: "",
    pinyin: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // QR modal
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Feed auto-scroll
  const [autoScroll, setAutoScroll] = useState(true);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  // Refs for audio engine & sequential chunk queue
  const engineRef = useRef<AudioCaptureEngine | null>(null);
  const chunkQueueRef = useRef<Blob[]>([]);
  const processingQueueRef = useRef(false);
  const directionRef = useRef<TranslationDirection>("auto");
  const lastSeqRef = useRef(0);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    if (segments.length > 0) {
      lastSeqRef.current = segments[segments.length - 1].seq;
    }
  }, [segments]);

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
        if (s.mode === "meeting") {
          setSourceMode("mixed");
        } else {
          setSourceMode("mic");
        }
        const initialSegments: SegmentData[] = Array.isArray(
          sessionRes.segments
        )
          ? sessionRes.segments
          : [];
        setSegments(initialSegments);
        if (initialSegments.length > 0) {
          lastSeqRef.current = initialSegments[initialSegments.length - 1].seq;
        }
        if (settingsRes) {
          setSettings(settingsRes);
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

  // SSE subscription
  useEffect(() => {
    if (!sessionId || loading || loadError) return;

    const es = new EventSource(
      `/api/sessions/${encodeURIComponent(sessionId)}/stream?afterSeq=${lastSeqRef.current}`
    );

    const handleSegment = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.id && typeof parsed.seq === "number") {
          setSegments((prev) => mergeSegments(prev, [parsed]));
        } else if (parsed?.segment) {
          setSegments((prev) => mergeSegments(prev, [parsed.segment]));
        }
      } catch {
        // ignore
      }
    };

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.onmessage = (e) => handleSegment(e.data);
    es.addEventListener("segment", (e) =>
      handleSegment((e as MessageEvent).data)
    );
    es.addEventListener("status", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        if (data?.status) {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  status: data.status,
                  direction: data.direction ?? prev.direction,
                  title: data.title ?? prev.title,
                }
              : prev
          );
        }
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [sessionId, loading, loadError]);

  // Auto-scroll feed
  useEffect(() => {
    if (autoScroll && segments.length > 0) {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [segments.length, autoScroll]);

  // Generate QR code when modal opens
  useEffect(() => {
    if (!qrOpen || !session?.roomCode || typeof window === "undefined") return;
    const roomUrl = `${window.location.origin}/room/${session.roomCode}`;
    QRCode.toDataURL(roomUrl, {
      width: 280,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [qrOpen, session?.roomCode]);

  // Cleanup audio capture engine on unmount
  useEffect(() => {
    return () => {
      if (engineRef.current) {
        engineRef.current.stop();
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
  }, [sessionId]);

  const handleStartRecording = async () => {
    setAudioError(null);
    try {
      const engine = new AudioCaptureEngine({
        sourceMode,
        micDeviceId: selectedDeviceId || undefined,
        vadSilenceMs: settings?.vadSilenceMs ?? 900,
        vadMaxChunkMs: settings?.vadMaxChunkMs ?? 7000,
        onChunk: (blob: Blob) => {
          chunkQueueRef.current.push(blob);
          setQueueCount(chunkQueueRef.current.length);
          void drainChunkQueue();
        },
        onLevel: (lvl: { mic: number; tab: number; mixed: number }) => {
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
      engineRef.current.stop();
      engineRef.current = null;
    }
    setIsRecording(false);
    setLevels({ mic: 0, tab: 0, mixed: 0 });
  };

  const handleDirectionChange = async (nextDir: TranslationDirection) => {
    setDirection(nextDir);
    directionRef.current = nextDir;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction: nextDir }),
      });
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
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contextNotes }),
      });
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
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.session) setSession(data.session);
      }
    } catch {
      // ignore
    }
  };

  const handleManualTextTest = async (e: React.FormEvent) => {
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

  const startEdit = (seg: SegmentData) => {
    setEditingId(seg.id);
    setEditDraft({
      textId: seg.textId,
      textZhTw: seg.textZhTw,
      pinyin: seg.pinyin,
    });
  };

  const saveEdit = async (segmentId: string) => {
    setSavingEdit(true);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/segments/${encodeURIComponent(segmentId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(editDraft),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.segment) {
          setSegments((prev) => mergeSegments(prev, [data.segment]));
        }
        setEditingId(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteSegment = async (segmentId: string) => {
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

  const copyRoomLink = async () => {
    if (!session || typeof window === "undefined") return;
    const roomUrl = `${window.location.origin}/room/${session.roomCode}`;
    try {
      await navigator.clipboard.writeText(roomUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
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
      <div className="min-h-[70vh] flex items-center justify-center p-8">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-600 mx-auto" />
          <p className="text-sm text-slate-600">Memuat Operator Studio...</p>
        </div>
      </div>
    );
  }

  if (loadError || !session) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">
          Sesi Tidak Ditemukan
        </h1>
        <p className="text-sm text-slate-600">{loadError}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  const roomUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${session.roomCode}`
      : `/room/${session.roomCode}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Top Action Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Link
            href="/"
            className="p-2 rounded-xl border border-stone-200 text-slate-600 hover:bg-stone-100 shrink-0"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 truncate">
                {session.title}
              </h1>
              {session.status === "live" ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stone-200 text-slate-600">
                  SELESAI
                </span>
              )}
              <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                {session.mode === "mimbar" ? "Mimbar / Ceramah" : "Meeting Online"}
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-stone-100 text-slate-700 border border-stone-200">
                Kode: {session.roomCode}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Operator Studio • Transkrip & Terjemahan Kontekstual ID ↔ 繁體中文
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-stone-100 text-slate-800 hover:bg-stone-200 border border-stone-200 transition"
          >
            <QrCode className="w-4 h-4 text-amber-700" />
            QR Peserta
          </button>

          <a
            href={`/projector/${session.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 transition"
          >
            <ExternalLink className="w-4 h-4 text-amber-400" />
            Layar Proyektor
          </a>

          <button
            onClick={handleToggleSessionStatus}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border transition ${
              session.status === "live"
                ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
            }`}
          >
            {session.status === "live" ? (
              <>
                <StopCircle className="w-4 h-4" />
                Akhiri Sesi
              </>
            ) : (
              <>
                <PlayCircle className="w-4 h-4" />
                Aktifkan Lagi
              </>
            )}
          </button>

          <Link
            href={`/session/${session.id}/minutes`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700 transition"
          >
            <FileText className="w-4 h-4" />
            Notulensi
          </Link>
        </div>
      </div>

      {/* Warning banner if API key missing */}
      {missingApiKey && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-amber-900">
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
            className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
          >
            Buka Pengaturan
          </Link>
        </div>
      )}

      {/* Error banner */}
      {audioError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-start justify-between gap-3 text-sm text-rose-800">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{audioError}</span>
          </div>
          <button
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
        {/* LEFT SIDEBAR: Audio Capture + Translation Controls + Quick Test */}
        <aside className="lg:col-span-4 space-y-4">
          {/* 1. Audio Capture Control Panel */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Kontrol Audio
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full ${
                  isRecording
                    ? "bg-rose-100 text-rose-700"
                    : isProcessingAI
                    ? "bg-amber-100 text-amber-800"
                    : "bg-stone-100 text-slate-600"
                }`}
              >
                {isRecording ? (
                  <>
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    Merekam...
                  </>
                ) : isProcessingAI ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Memproses AI...
                  </>
                ) : (
                  "Siap Merekam"
                )}
              </span>
            </div>

            {/* Source Selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">
                Sumber Audio
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    {
                      id: "mic",
                      label: "Mic / Mixer USB",
                      desc: "Cocok untuk Mimbar / Ceramah langsung",
                      icon: Mic,
                    },
                    {
                      id: "tab",
                      label: "Audio Tab Meeting",
                      desc: "Tangkap suara Zoom / Meet / Teams di browser",
                      icon: Monitor,
                    },
                    {
                      id: "mixed",
                      label: "Gabungan (Mic + Meeting)",
                      desc: "Rekam suara Anda dan peserta meeting sekaligus",
                      icon: Layers,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = sourceMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isRecording}
                      onClick={() => setSourceMode(item.id)}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition ${
                        active
                          ? "bg-amber-50/80 border-amber-400 text-slate-900"
                          : "bg-white border-stone-200 text-slate-700 hover:bg-stone-50"
                      } disabled:opacity-60`}
                    >
                      <Icon
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          active ? "text-amber-700" : "text-slate-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">{item.label}</p>
                        <p className="text-[11px] text-slate-500">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Microphone Device Dropdown */}
            {sourceMode !== "tab" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-600">
                    Perangkat Mikrofon / Mixer
                  </label>
                  <button
                    type="button"
                    onClick={() => void refreshDevices()}
                    className="text-[11px] text-amber-700 hover:underline inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Segarkan
                  </button>
                </div>
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  disabled={isRecording}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:opacity-60"
                >
                  {micDevices.length === 0 ? (
                    <option value="">Mikrofon Default Sistem</option>
                  ) : (
                    micDevices.map((dev, i) => (
                      <option key={dev.deviceId || i} value={dev.deviceId}>
                        {dev.label || `Mikrofon ${i + 1}`}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {/* Live VU Meter Bars */}
            <div className="space-y-2 pt-1">
              {sourceMode !== "tab" && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>Level Mic</span>
                    <span className="font-mono">
                      {Math.round(Math.min(1, levels.mic) * 100)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500 transition-all duration-75"
                      style={{
                        width: `${Math.min(100, Math.round(levels.mic * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {sourceMode !== "mic" && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>
                      {sourceMode === "mixed"
                        ? "Level Audio Tab / Gabungan"
                        : "Level Audio Tab"}
                    </span>
                    <span className="font-mono">
                      {Math.round(
                        Math.min(
                          1,
                          sourceMode === "mixed" ? levels.mixed : levels.tab
                        ) * 100
                      )}
                      %
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 via-amber-500 to-rose-500 transition-all duration-75"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (sourceMode === "mixed"
                              ? levels.mixed
                              : levels.tab) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Big Start / Stop Button */}
            <button
              type="button"
              onClick={isRecording ? handleStopRecording : handleStartRecording}
              className={`w-full py-3.5 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition ${
                isRecording
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : "bg-amber-600 hover:bg-amber-700 text-white"
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  Hentikan Perekaman
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  Mulai Transkrip & Terjemahan
                </>
              )}
            </button>

            {/* AI Queue status */}
            {(isProcessingAI || queueCount > 0) && (
              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memproses AI...
                </span>
                {queueCount > 0 && (
                  <span className="font-mono text-[11px]">
                    Antrean: {queueCount}
                  </span>
                )}
              </div>
            )}
          </section>

          {/* 2. Translation Controls */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Pengaturan Terjemahan
            </h2>

            {/* Direction selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">
                Arah Bahasa
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { value: "auto", label: "Auto (ID ↔ 繁中)" },
                    { value: "id-to-zh", label: "ID → 繁中" },
                    { value: "zh-to-id", label: "繁中 → ID" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void handleDirectionChange(opt.value)}
                    className={`px-2 py-2 rounded-xl text-xs font-medium border transition ${
                      direction === opt.value
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-white text-slate-700 border-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggle Pinyin */}
            <div className="flex items-center justify-between py-1">
              <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Type className="w-4 h-4 text-amber-700" />
                Tampilkan Pinyin
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showPinyin}
                onClick={() => setShowPinyin((v) => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                  showPinyin ? "bg-amber-600" : "bg-stone-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                    showPinyin ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {/* Quick Context Notes Editor */}
            <div className="space-y-1.5 pt-1 border-t border-stone-100">
              <label className="text-xs font-semibold text-slate-600">
                Catatan Konteks Sesi (Nama Pembicara / Topik)
              </label>
              <textarea
                rows={3}
                value={contextNotes}
                onChange={(e) => setContextNotes(e.target.value)}
                placeholder="Contoh: Ceramah Pandita Lin tentang Sutra Hati & rapat pembangunan Vihara tahap 2..."
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="button"
                onClick={() => void handleSaveContext()}
                disabled={savingContext}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-stone-900 text-white hover:bg-slate-800 disabled:opacity-50 transition"
              >
                {savingContext ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : contextSaved ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {contextSaved ? "Tersimpan" : "Simpan Konteks"}
              </button>
            </div>
          </section>

          {/* 3. Quick Text Test Bar */}
          <section className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-2.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Uji Terjemahan Cepat
              </h2>
              <p className="text-[11px] text-slate-500">
                Uji akurasi kamus istilah tanpa mikrofon sebelum acara dimulai.
              </p>
            </div>
            <form onSubmit={handleManualTextTest} className="space-y-2">
              <textarea
                rows={2}
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="Ketik kalimat Bahasa Indonesia atau 繁體中文..."
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={testingText || !manualText.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200/70 disabled:opacity-50 transition"
              >
                {testingText ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menerjemahkan...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Uji Terjemahan
                  </>
                )}
              </button>
            </form>
          </section>
        </aside>

        {/* RIGHT MAIN AREA: Live Transcript & Translation Feed */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-stone-200 shadow-xs flex flex-col min-h-[600px]">
          <div className="px-5 py-3.5 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Feed Transkrip & Terjemahan Langsung
              </h2>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-stone-100 text-slate-600">
                {segments.length} segmen
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              {!sseConnected && (
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <WifiOff className="w-3.5 h-3.5" />
                  Menyambung...
                </span>
              )}
              <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                  className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                />
                Auto-gulir
              </label>
            </div>
          </div>

          <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[75vh]">
            {segments.length === 0 ? (
              <div className="py-20 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                  <Radio className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  Belum ada transkrip pada sesi ini.
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Klik <strong>Mulai Transkrip & Terjemahan</strong> di panel
                  kiri atau gunakan kolom <strong>Uji Terjemahan Cepat</strong>.
                </p>
              </div>
            ) : (
              segments.map((seg) => {
                const isEditing = editingId === seg.id;
                return (
                  <article
                    key={seg.id}
                    className="rounded-xl border border-stone-200 p-4 hover:border-amber-300/80 transition bg-stone-50/40"
                  >
                    {/* Card meta header */}
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700 bg-white border border-stone-200 px-2 py-0.5 rounded-md">
                          #{seg.seq}
                        </span>
                        <span>{formatTime(seg.createdAt)}</span>
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 font-medium text-[11px]">
                          {seg.detectedLang === "zh-TW"
                            ? "繁體中文"
                            : seg.detectedLang === "mixed"
                            ? "Campuran (ID/繁中)"
                            : "Indonesia"}
                        </span>
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(seg)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition"
                            title="Sunting segmen"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSegment(seg.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition"
                            title="Hapus segmen"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600">
                            Bahasa Indonesia
                          </label>
                          <textarea
                            rows={2}
                            value={editDraft.textId}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                textId: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600">
                            繁體中文
                          </label>
                          <textarea
                            rows={2}
                            value={editDraft.textZhTw}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                textZhTw: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            lang="zh-Hant"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-600">
                            Pinyin
                          </label>
                          <input
                            type="text"
                            value={editDraft.pinyin}
                            onChange={(e) =>
                              setEditDraft((d) => ({
                                ...d,
                                pinyin: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void saveEdit(seg.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-50"
                          >
                            {savingEdit ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 rounded-lg bg-stone-200 text-slate-700 text-xs font-medium hover:bg-stone-300"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Bahasa Indonesia
                          </p>
                          <p className="text-sm sm:text-base text-slate-800 leading-relaxed">
                            {seg.textId}
                          </p>
                        </div>
                        <div className="space-y-1 md:border-l md:border-stone-200 md:pl-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700/70">
                            繁體中文
                          </p>
                          <p
                            className="text-base sm:text-lg font-medium text-slate-900 leading-relaxed"
                            lang="zh-Hant"
                          >
                            {seg.textZhTw}
                          </p>
                          {showPinyin && seg.pinyin && (
                            <p className="text-xs text-amber-700/90 leading-relaxed">
                              {seg.pinyin}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>
        </section>
      </div>

      {/* QR Peserta Modal */}
      {qrOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-stone-200 max-w-sm w-full p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                QR Peserta Mobile
              </h3>
              <button
                onClick={() => setQrOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-stone-100"
                aria-label="Tutup modal QR"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Peserta dapat memindai kode QR ini untuk mengikuti terjemahan
              langsung di ponsel mereka.
            </p>

            <div className="flex flex-col items-center justify-center py-2">
              {qrDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrDataUrl}
                  alt={`QR Ruangan ${session.roomCode}`}
                  className="w-56 h-56 rounded-xl border border-stone-200 p-2 bg-white"
                />
              ) : (
                <div className="w-56 h-56 rounded-xl bg-stone-100 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
                </div>
              )}
              <div className="mt-3 text-center">
                <p className="text-[11px] uppercase tracking-wider text-slate-500">
                  Kode Ruangan
                </p>
                <p className="font-mono text-2xl font-bold tracking-widest text-amber-700">
                  {session.roomCode}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-stone-100 rounded-xl p-2 border border-stone-200">
              <input
                type="text"
                readOnly
                value={roomUrl}
                className="flex-1 bg-transparent text-xs font-mono text-slate-700 px-1 focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={() => void copyRoomLink()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 shrink-0 transition"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Disalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin Link
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
