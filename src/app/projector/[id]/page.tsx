"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import {
  Maximize,
  Minimize,
  Minus,
  Moon,
  Plus,
  QrCode,
  Radio,
  Sun,
  Type,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import type { SpeakerProfile } from "@/db/schema";
import {
  useSessionStream,
  type SegmentData,
  type SessionData,
  type SessionStatusUpdate,
} from "@/hooks/useSessionStream";
import { useWakeLock } from "@/hooks/useWakeLock";
import { getSpeakerColorById, getSpeakerColorClasses } from "@/lib/speakers";

export default function ProjectorPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [initialSegments, setInitialSegments] = useState<SegmentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Display controls
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [fontStep, setFontStep] = useState<number>(2); // 0..5
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [showSpeakers, setShowSpeakers] = useState<boolean>(true);
  const [speakers, setSpeakers] = useState<SpeakerProfile[]>([]);
  const [showQr, setShowQr] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [toolbarVisible, setToolbarVisible] = useState<boolean>(true);

  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoveringToolbarRef = useRef(false);

  // Keep projector screen awake at all times
  useWakeLock(true);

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
  }, []);

  const { segments, connected } = useSessionStream({
    sessionId,
    initialSegments,
    enabled: Boolean(sessionId && !loading && !error),
    onStatusUpdate: handleStatusUpdate,
    onSpeakersUpdate: setSpeakers,
  });

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore browser fullscreen denial
    }
  }, []);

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
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      revealToolbar();
      if (e.key === "+" || e.key === "=") {
        setFontStep((s) => Math.min(5, s + 1));
      } else if (e.key === "-") {
        setFontStep((s) => Math.max(0, s - 1));
      } else if (e.key.toLowerCase() === "p") {
        setShowPinyin((v) => !v);
      } else if (e.key.toLowerCase() === "s") {
        setShowSpeakers((v) => !v);
      } else if (e.key.toLowerCase() === "t") {
        setTheme((t) => (t === "dark" ? "light" : "dark"));
      } else if (e.key.toLowerCase() === "q") {
        setShowQr((v) => !v);
      } else if (e.key.toLowerCase() === "f") {
        void toggleFullscreen();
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
  }, [revealToolbar, toggleFullscreen]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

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
        setSpeakers(
          Array.isArray(data.session?.speakers) ? data.session.speakers : []
        );
        const loaded: SegmentData[] = Array.isArray(data.segments)
          ? data.segments
          : [];
        setInitialSegments(loaded);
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
      color: { dark: "#18181b", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [session?.roomCode]);

  // Show latest 3 segments
  const visibleSegments = useMemo(() => {
    return segments.slice(-3);
  }, [segments]);

  const fontSizeClasses = useMemo(() => {
    const map = [
      {
        id: "text-xl md:text-2xl",
        zh: "text-2xl md:text-3xl",
        pinyin: "text-sm md:text-base",
      },
      {
        id: "text-2xl md:text-3xl",
        zh: "text-3xl md:text-4xl",
        pinyin: "text-base md:text-lg",
      },
      {
        id: "text-3xl md:text-4xl",
        zh: "text-4xl md:text-5xl",
        pinyin: "text-lg md:text-xl",
      },
      {
        id: "text-4xl md:text-5xl",
        zh: "text-5xl md:text-6xl",
        pinyin: "text-xl md:text-2xl",
      },
      {
        id: "text-5xl md:text-6xl",
        zh: "text-6xl md:text-7xl",
        pinyin: "text-2xl md:text-3xl",
      },
      {
        id: "text-5xl md:text-7xl",
        zh: "text-6xl md:text-8xl",
        pinyin: "text-2xl md:text-3xl",
      },
    ];
    return map[fontStep] ?? map[2];
  }, [fontStep]);

  const isDark = theme === "dark";

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-200 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-zinc-400">Memuat Layar Proyektor...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-xl font-semibold text-zinc-100">
            Sesi Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-400">
            {error || "Periksa kembali tautan layar proyektor."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen w-full flex flex-col justify-between transition-colors duration-300 select-none ${
        isDark ? "bg-zinc-950 text-zinc-50" : "bg-zinc-50 text-zinc-900"
      }`}
    >
      {/* Top minimal status header */}
      <header
        className={`px-6 md:px-12 pt-6 pb-3 flex items-center justify-between transition-opacity duration-300 ${
          toolbarVisible ? "opacity-100" : "opacity-35"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {session.status === "live" ? (
            <span
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wider border ${
                isDark
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE
            </span>
          ) : (
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium ${
                isDark
                  ? "bg-zinc-900 text-zinc-400 border border-zinc-800"
                  : "bg-zinc-200/80 text-zinc-600"
              }`}
            >
              SELESAI
            </span>
          )}
          <h1
            className={`text-sm md:text-base font-medium truncate ${
              isDark ? "text-zinc-400" : "text-zinc-600"
            }`}
          >
            {session.title}
          </h1>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!connected && (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-500">
              <WifiOff className="w-3.5 h-3.5" />
              Menyambung ulang...
            </span>
          )}
          <span
            className={`font-mono text-xs md:text-sm px-3 py-1 rounded-lg border tracking-wider ${
              isDark
                ? "bg-zinc-900/80 border-zinc-800 text-zinc-300"
                : "bg-white border-zinc-200/80 text-zinc-700"
            }`}
          >
            {session.roomCode}
          </span>
        </div>
      </header>

      {/* Main Subtitle Stage */}
      <main className="flex-1 flex flex-col justify-center px-6 md:px-14 lg:px-24 py-6 max-w-[1600px] w-full mx-auto">
        {visibleSegments.length === 0 ? (
          <div className="text-center space-y-5 py-16">
            <div
              className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl border ${
                isDark
                  ? "bg-zinc-900 text-amber-400 border-zinc-800"
                  : "bg-white text-amber-600 border-zinc-200/80 shadow-xs"
              }`}
            >
              <Radio className="w-7 h-7 animate-pulse" />
            </div>
            <div className="space-y-2">
              <p
                className={`text-2xl md:text-4xl font-semibold tracking-tight ${
                  isDark ? "text-zinc-100" : "text-zinc-900"
                }`}
              >
                Menunggu suara pembicara...
              </p>
              <p
                className={`text-xl md:text-3xl font-medium font-zh ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
                lang="zh-Hant"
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
              const speakerLabel =
                seg.speakerLabel?.trim() ||
                speakers.find((s) => s.id === seg.speakerId)?.label ||
                "";
              const speakerColor = getSpeakerColorById(speakers, seg.speakerId);
              const speakerStyle = getSpeakerColorClasses(speakerColor, isDark);
              return (
                <div
                  key={seg.id}
                  className={`transition-all duration-500 rounded-2xl ${
                    isLatest
                      ? isDark
                        ? "bg-zinc-900/75 border border-zinc-800 p-7 md:p-10 shadow-2xl shadow-black/50"
                        : "bg-white border border-zinc-200/90 p-7 md:p-10 shadow-lg shadow-zinc-200/60"
                      : isDark
                        ? "opacity-35 px-7 py-2"
                        : "opacity-40 px-7 py-2"
                  }`}
                >
                  {showSpeakers && speakerLabel && (
                    <div className="mb-2.5">
                      <span
                        className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs md:text-sm font-semibold border ${speakerStyle.pill}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${speakerStyle.dot}`}
                        />
                        {speakerLabel}
                      </span>
                    </div>
                  )}

                  {/* Traditional Chinese */}
                  {seg.textZhTw && (
                    <p
                      className={`font-semibold leading-snug tracking-wide font-zh ${
                        isOlder ? "text-xl md:text-2xl" : fontSizeClasses.zh
                      } ${isDark ? "text-zinc-50" : "text-zinc-950"}`}
                      lang="zh-Hant"
                    >
                      {seg.textZhTw}
                    </p>
                  )}

                  {/* Optional Pinyin */}
                  {showPinyin && seg.pinyin && (
                    <p
                      className={`mt-2.5 font-normal tracking-wide ${
                        isOlder ? "text-sm md:text-base" : fontSizeClasses.pinyin
                      } ${isDark ? "text-amber-400/85" : "text-amber-700/90"}`}
                    >
                      {seg.pinyin}
                    </p>
                  )}

                  {/* Bahasa Indonesia */}
                  {seg.textId && (
                    <p
                      className={`mt-3.5 font-normal leading-snug ${
                        isOlder ? "text-lg md:text-xl" : fontSizeClasses.id
                      } ${isDark ? "text-zinc-300" : "text-zinc-700"}`}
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
          className={`fixed bottom-20 right-6 z-30 rounded-2xl p-4 shadow-2xl border flex flex-col items-center gap-2 backdrop-blur-md ${
            isDark
              ? "bg-zinc-900/95 border-zinc-800 text-zinc-100"
              : "bg-white/95 border-zinc-200/80 text-zinc-900"
          }`}
        >
          <div className="w-full flex items-center justify-between gap-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-500">
              Pindai Peserta
            </span>
            <button
              type="button"
              onClick={() => setShowQr(false)}
              className={`p-1 rounded-md transition ${
                isDark ? "hover:bg-zinc-800" : "hover:bg-zinc-100"
              }`}
              aria-label="Tutup QR"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR Room ${session.roomCode}`}
            className="w-40 h-40 rounded-lg bg-white p-1"
          />
          <div className="text-center">
            <p className="text-[11px] opacity-60">Kode Ruangan</p>
            <p className="font-mono text-lg font-bold tracking-widest text-amber-500">
              {session.roomCode}
            </p>
          </div>
        </div>
      )}

      {/* Floating Auto-Hiding Glass Bottom Toolbar */}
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
          className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 rounded-2xl border shadow-xl backdrop-blur-md ${
            isDark
              ? "bg-zinc-900/80 border-zinc-800/90 text-zinc-200"
              : "bg-white/85 border-zinc-200/90 text-zinc-800"
          }`}
        >
          {/* Font size */}
          <div
            className={`flex items-center gap-0.5 pr-1.5 mr-0.5 border-r ${
              isDark ? "border-zinc-800" : "border-zinc-200"
            }`}
          >
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.max(0, s - 1))}
              disabled={fontStep === 0}
              className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-zinc-500/15 disabled:opacity-35 transition"
              title="Perkecil huruf (-)"
            >
              <Minus className="w-3.5 h-3.5" />
              <span>A</span>
            </button>
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.min(5, s + 1))}
              disabled={fontStep === 5}
              className="inline-flex items-center gap-0.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:bg-zinc-500/15 disabled:opacity-35 transition"
              title="Perbesar huruf (+)"
            >
              <span>A</span>
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Toggle Pinyin */}
          <button
            type="button"
            onClick={() => setShowPinyin((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
              showPinyin
                ? "bg-amber-600/15 text-amber-500 border border-amber-500/30"
                : "hover:bg-zinc-500/15 opacity-75"
            }`}
            title="Tampilkan/Sembunyikan Pinyin (P)"
          >
            <Type className="w-3.5 h-3.5" />
            <span>Pinyin</span>
          </button>

          {/* Toggle Speaker */}
          <button
            type="button"
            onClick={() => setShowSpeakers((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
              showSpeakers
                ? "bg-amber-600/15 text-amber-500 border border-amber-500/30"
                : "hover:bg-zinc-500/15 opacity-75"
            }`}
            title="Tampilkan/Sembunyikan Pembicara (S)"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pembicara</span>
          </button>

          {/* Toggle Theme */}
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium hover:bg-zinc-500/15 transition"
            title="Ubah Tema Gelap/Terang (T)"
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Terang</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-zinc-700" />
                <span className="hidden sm:inline">Gelap</span>
              </>
            )}
          </button>

          {/* Toggle QR */}
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
              showQr
                ? "bg-amber-600/15 text-amber-500 border border-amber-500/30"
                : "hover:bg-zinc-500/15"
            }`}
            title="Tampilkan QR Peserta (Q)"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">QR</span>
          </button>

          {/* Toggle Fullscreen */}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium hover:bg-zinc-500/15 transition"
            title="Layar Penuh (F)"
          >
            {isFullscreen ? (
              <>
                <Minimize className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </>
            ) : (
              <>
                <Maximize className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Layar Penuh</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
