"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import {
  Maximize,
  Minimize,
  Moon,
  Sun,
  QrCode,
  Type,
  Minus,
  Plus,
  Radio,
  WifiOff,
  X,
} from "lucide-react";
import type {
  DetectedLanguage,
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";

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

export default function ProjectorPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [segments, setSegments] = useState<SegmentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  // Display controls
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [fontStep, setFontStep] = useState<number>(2); // 0..5
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [showQr, setShowQr] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [toolbarVisible, setToolbarVisible] = useState<boolean>(true);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveringToolbarRef = useRef(false);
  const lastSeqRef = useRef(0);

  // Sync lastSeqRef
  useEffect(() => {
    if (segments.length > 0) {
      lastSeqRef.current = segments[segments.length - 1].seq;
    }
  }, [segments]);

  // Auto-hide toolbar on mouse inactivity
  const revealToolbar = useCallback(() => {
    setToolbarVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (!hoveringToolbarRef.current) {
        setToolbarVisible(false);
      }
    }, 4000);
  }, []);

  useEffect(() => {
    revealToolbar();
    const onMove = () => revealToolbar();
    const onKey = (e: KeyboardEvent) => {
      revealToolbar();
      if (e.key === "+" || e.key === "=") {
        setFontStep((s) => Math.min(5, s + 1));
      } else if (e.key === "-") {
        setFontStep((s) => Math.max(0, s - 1));
      } else if (e.key.toLowerCase() === "p") {
        setShowPinyin((v) => !v);
      } else if (e.key.toLowerCase() === "t") {
        setTheme((t) => (t === "dark" ? "light" : "dark"));
      } else if (e.key.toLowerCase() === "q") {
        setShowQr((v) => !v);
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("touchstart", onMove);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchstart", onMove);
      window.removeEventListener("keydown", onKey);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [revealToolbar]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser fullscreen denial
    }
  };

  // Initial fetch
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetch(`/api/sessions/${encodeURIComponent(sessionId)}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Sesi tidak ditemukan.");
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setSession(data.session ?? null);
        const initialSegments: SegmentData[] = Array.isArray(data.segments)
          ? data.segments
          : [];
        setSegments(initialSegments);
        if (initialSegments.length > 0) {
          lastSeqRef.current = initialSegments[initialSegments.length - 1].seq;
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat sesi.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  // Generate QR code when session is loaded
  useEffect(() => {
    if (!session?.roomCode || typeof window === "undefined") return;
    const roomUrl = `${window.location.origin}/room/${session.roomCode}`;
    QRCode.toDataURL(roomUrl, {
      width: 220,
      margin: 2,
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [session?.roomCode]);

  // Subscribe to SSE stream
  useEffect(() => {
    if (!sessionId || loading || error) return;

    const url = `/api/sessions/${encodeURIComponent(sessionId)}/stream?afterSeq=${lastSeqRef.current}`;
    const es = new EventSource(url);

    const handlePayload = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        if (!parsed) return;
        if (parsed.type === "segment" && parsed.segment) {
          setSegments((prev) => mergeSegments(prev, [parsed.segment]));
        } else if (parsed.type === "segments" && Array.isArray(parsed.segments)) {
          setSegments((prev) => mergeSegments(prev, parsed.segments));
        } else if (parsed.type === "status" && parsed.status) {
          setSession((prev) =>
            prev ? { ...prev, status: parsed.status } : prev
          );
        } else if (parsed.type === "session" && parsed.session) {
          setSession(parsed.session);
        } else if (parsed.id && typeof parsed.seq === "number") {
          setSegments((prev) => mergeSegments(prev, [parsed]));
        } else if (Array.isArray(parsed)) {
          setSegments((prev) => mergeSegments(prev, parsed));
        }
      } catch {
        // Ignore malformed heartbeat/comment frames
      }
    };

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => handlePayload(e.data);
    es.addEventListener("segment", (e) =>
      handlePayload((e as MessageEvent).data)
    );
    es.addEventListener("segments", (e) =>
      handlePayload((e as MessageEvent).data)
    );
    es.addEventListener("status", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data);
        const nextStatus = typeof data === "string" ? data : data?.status;
        if (nextStatus) {
          setSession((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        }
      } catch {
        // ignore
      }
    });

    return () => {
      es.close();
      setConnected(false);
    };
  }, [sessionId, loading, error]);

  // Show latest 3 segments
  const visibleSegments = useMemo(() => {
    return segments.slice(-3);
  }, [segments]);

  const fontSizeClasses = useMemo(() => {
    const map = [
      { id: "text-xl md:text-2xl", zh: "text-2xl md:text-3xl", pinyin: "text-sm md:text-base" },
      { id: "text-2xl md:text-3xl", zh: "text-3xl md:text-4xl", pinyin: "text-base md:text-lg" },
      { id: "text-3xl md:text-4xl", zh: "text-4xl md:text-5xl", pinyin: "text-lg md:text-xl" },
      { id: "text-4xl md:text-5xl", zh: "text-5xl md:text-6xl", pinyin: "text-xl md:text-2xl" },
      { id: "text-5xl md:text-6xl", zh: "text-6xl md:text-7xl", pinyin: "text-2xl md:text-3xl" },
      { id: "text-5xl md:text-7xl", zh: "text-6xl md:text-8xl", pinyin: "text-2xl md:text-3xl" },
    ];
    return map[fontStep] ?? map[2];
  }, [fontStep]);

  const isDark = theme === "dark";

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-amber-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-lg text-slate-400">Memuat Layar Proyektor...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-2xl font-semibold text-amber-400">
            Sesi Tidak Ditemukan
          </h1>
          <p className="text-slate-400">{error || "Periksa kembali tautan layar proyektor."}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between transition-colors duration-300 select-none ${
        isDark
          ? "bg-slate-950 text-slate-50"
          : "bg-stone-50 text-slate-900"
      }`}
    >
      {/* Top minimal status header */}
      <header
        className={`px-6 md:px-10 pt-5 pb-3 flex items-center justify-between transition-opacity duration-300 ${
          toolbarVisible ? "opacity-100" : "opacity-40"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {session.status === "live" ? (
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold tracking-wide bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              LIVE
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                isDark
                  ? "bg-slate-800 text-slate-400"
                  : "bg-stone-200 text-slate-600"
              }`}
            >
              SELESAI
            </span>
          )}
          <h1
            className={`text-base md:text-lg font-medium truncate ${
              isDark ? "text-slate-300" : "text-slate-700"
            }`}
          >
            {session.title}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!connected && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-400">
              <WifiOff className="w-3.5 h-3.5" />
              Menyambung ulang...
            </span>
          )}
          <span
            className={`font-mono text-xs md:text-sm px-3 py-1 rounded-lg border ${
              isDark
                ? "bg-slate-900/80 border-slate-800 text-amber-300"
                : "bg-white border-stone-200 text-amber-700"
            }`}
          >
            KODE: {session.roomCode}
          </span>
        </div>
      </header>

      {/* Main Subtitle Stage */}
      <main className="flex-1 flex flex-col justify-center px-6 md:px-14 lg:px-20 py-6 max-w-[1600px] w-full mx-auto">
        {visibleSegments.length === 0 ? (
          <div className="text-center space-y-5 py-16">
            <div
              className={`inline-flex items-center justify-center w-16 h-16 rounded-2xl ${
                isDark
                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                  : "bg-amber-100 text-amber-700 border border-amber-200"
              }`}
            >
              <Radio className="w-8 h-8 animate-pulse" />
            </div>
            <div className="space-y-2">
              <p
                className={`text-2xl md:text-4xl font-semibold tracking-tight ${
                  isDark ? "text-slate-200" : "text-slate-800"
                }`}
              >
                Menunggu suara pembicara...
              </p>
              <p
                className={`text-xl md:text-3xl font-medium ${
                  isDark ? "text-amber-300/80" : "text-amber-700"
                }`}
              >
                等待講者發言中⋯
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-8 md:space-y-10">
            {visibleSegments.map((seg, idx) => {
              const isLatest = idx === visibleSegments.length - 1;
              const isOlder = idx < visibleSegments.length - 1;
              return (
                <div
                  key={seg.id}
                  className={`transition-all duration-500 rounded-2xl ${
                    isLatest
                      ? isDark
                        ? "bg-slate-900/70 border border-amber-500/30 p-6 md:p-8 shadow-2xl shadow-black/40"
                        : "bg-white border border-amber-300 p-6 md:p-8 shadow-xl shadow-stone-200/80"
                      : isDark
                      ? "opacity-45 px-6 py-2"
                      : "opacity-50 px-6 py-2"
                  }`}
                >
                  {/* Traditional Chinese */}
                  {seg.textZhTw && (
                    <p
                      className={`font-semibold leading-snug tracking-wide ${
                        isOlder ? "text-xl md:text-2xl" : fontSizeClasses.zh
                      } ${isDark ? "text-amber-200" : "text-slate-900"}`}
                      lang="zh-Hant"
                    >
                      {seg.textZhTw}
                    </p>
                  )}

                  {/* Optional Pinyin */}
                  {showPinyin && seg.pinyin && (
                    <p
                      className={`mt-2 font-normal tracking-wide ${
                        isOlder ? "text-sm md:text-base" : fontSizeClasses.pinyin
                      } ${isDark ? "text-amber-400/80" : "text-amber-700/90"}`}
                    >
                      {seg.pinyin}
                    </p>
                  )}

                  {/* Bahasa Indonesia */}
                  {seg.textId && (
                    <p
                      className={`mt-3 font-medium leading-snug ${
                        isOlder ? "text-lg md:text-xl" : fontSizeClasses.id
                      } ${isDark ? "text-slate-50" : "text-slate-800"}`}
                    >
                      {seg.textId}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Optional Floating QR Badge for attendees to scan */}
      {showQr && qrDataUrl && (
        <div
          className={`fixed bottom-20 right-6 z-30 rounded-2xl p-4 shadow-2xl border flex flex-col items-center gap-2 ${
            isDark
              ? "bg-slate-900 border-slate-700 text-slate-100"
              : "bg-white border-stone-200 text-slate-900"
          }`}
        >
          <div className="w-full flex items-center justify-between gap-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-500">
              Pindai Peserta
            </span>
            <button
              onClick={() => setShowQr(false)}
              className="p-1 rounded-md hover:bg-slate-800/30"
              aria-label="Tutup QR"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR Room ${session.roomCode}`}
            className="w-40 h-40 rounded-lg bg-white p-1"
          />
          <div className="text-center">
            <p className="text-xs opacity-70">Kode Ruangan</p>
            <p className="font-mono text-lg font-bold tracking-widest text-amber-500">
              {session.roomCode}
            </p>
          </div>
        </div>
      )}

      {/* Floating Auto-Hiding Bottom Toolbar */}
      <div
        onMouseEnter={() => {
          hoveringToolbarRef.current = true;
          setToolbarVisible(true);
        }}
        onMouseLeave={() => {
          hoveringToolbarRef.current = false;
          revealToolbar();
        }}
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-40 transition-all duration-300 ${
          toolbarVisible
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-4 pointer-events-none"
        }`}
      >
        <div
          className={`flex items-center gap-1.5 sm:gap-2 px-3 py-2 rounded-2xl border shadow-2xl backdrop-blur-md ${
            isDark
              ? "bg-slate-900/90 border-slate-700/80 text-slate-200"
              : "bg-white/95 border-stone-300 text-slate-800"
          }`}
        >
          {/* Font size */}
          <div className="flex items-center gap-1 pr-2 border-r border-slate-700/40">
            <button
              onClick={() => setFontStep((s) => Math.max(0, s - 1))}
              disabled={fontStep === 0}
              className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg text-sm font-semibold hover:bg-amber-500/15 disabled:opacity-35 transition"
              title="Perkecil huruf (-)"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>A</span>
            </button>
            <button
              onClick={() => setFontStep((s) => Math.min(5, s + 1))}
              disabled={fontStep === 5}
              className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-lg text-sm font-semibold hover:bg-amber-500/15 disabled:opacity-35 transition"
              title="Perbesar huruf (+)"
            >
              <span>A</span>
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Toggle Pinyin */}
          <button
            onClick={() => setShowPinyin((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
              showPinyin
                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                : "hover:bg-slate-500/15 opacity-75"
            }`}
            title="Tampilkan/Sembunyikan Pinyin (P)"
          >
            <Type className="w-4 h-4" />
            <span>Pinyin</span>
          </button>

          {/* Toggle Theme */}
          <button
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium hover:bg-slate-500/15 transition"
            title="Ubah Tema Gelap/Terang (T)"
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">Terang</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-slate-700" />
                <span className="hidden sm:inline">Gelap</span>
              </>
            )}
          </button>

          {/* Toggle QR */}
          <button
            onClick={() => setShowQr((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition ${
              showQr
                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                : "hover:bg-slate-500/15"
            }`}
            title="Tampilkan QR Peserta (Q)"
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">QR</span>
          </button>

          {/* Toggle Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium hover:bg-slate-500/15 transition"
            title="Layar Penuh"
          >
            {isFullscreen ? (
              <>
                <Minimize className="w-4 h-4" />
                <span className="hidden sm:inline">Keluar</span>
              </>
            ) : (
              <>
                <Maximize className="w-4 h-4" />
                <span className="hidden sm:inline">Layar Penuh</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
