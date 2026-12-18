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
import { BrandMark } from "@/components/BrandMark";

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
      color: { dark: "#111113", light: "#ffffff" },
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
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0c] text-zinc-200">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#e08238] border-t-transparent" />
          <p className="text-sm text-zinc-400">Memuat Layar Proyektor...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0c] p-6 text-zinc-100">
        <div className="max-w-md space-y-3 text-center">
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
      className={`relative flex min-h-screen w-full select-none flex-col justify-between transition-colors duration-300 ${
        isDark
          ? "bg-[#0a0a0c] text-zinc-50"
          : "bg-[#f6f6f3] text-zinc-900"
      }`}
    >
      {/* Subtle Ambient Radial Stage Glow in Dark Mode */}
      {isDark && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(224,130,56,0.07),transparent_60%)]"
        />
      )}

      {/* Top minimal status header */}
      <header
        className={`relative z-10 flex items-center justify-between px-6 pt-6 pb-3 transition-opacity duration-300 md:px-12 ${
          toolbarVisible ? "opacity-100" : "opacity-35"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isDark
                ? "border-white/10 bg-[#121215] text-zinc-100"
                : "border-zinc-900/10 bg-white text-zinc-900"
            }`}
          >
            <BrandMark className="h-4 w-4" />
          </span>

          {session.status === "live" ? (
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wider ${
                isDark
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE
            </span>
          ) : (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ${
                isDark
                  ? "border border-white/10 bg-[#121215] text-zinc-400"
                  : "bg-zinc-200/80 text-zinc-600"
              }`}
            >
              SELESAI
            </span>
          )}
          <h1
            className={`truncate text-sm font-medium md:text-base ${
              isDark ? "text-zinc-400" : "text-zinc-600"
            }`}
          >
            {session.title}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {!connected && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#e08238]">
              <WifiOff className="h-3.5 w-3.5" />
              Menyambung ulang...
            </span>
          )}
          <span
            className={`font-mono-code rounded-xl border px-3 py-1 text-xs tracking-wider md:text-sm ${
              isDark
                ? "border-white/10 bg-[#121215]/90 text-zinc-300"
                : "border-zinc-200/80 bg-white text-zinc-700"
            }`}
          >
            {session.roomCode}
          </span>
        </div>
      </header>

      {/* Main Subtitle Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-center px-6 py-6 md:px-14 lg:px-24">
        {visibleSegments.length === 0 ? (
          <div className="space-y-5 py-16 text-center">
            <div
              className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl border ${
                isDark
                  ? "border-white/10 bg-[#121215] text-[#e08238]"
                  : "border-zinc-200/80 bg-white text-[#c96a22] shadow-xs"
              }`}
            >
              <Radio className="h-7 w-7 animate-pulse" />
            </div>
            <div className="space-y-2">
              <p
                className={`text-2xl font-semibold tracking-tight md:text-4xl ${
                  isDark ? "text-zinc-100" : "text-zinc-900"
                }`}
              >
                Menunggu suara pembicara...
              </p>
              <p
                className={`font-zh text-xl font-medium md:text-3xl ${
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
                  className={`rounded-2xl transition-all duration-500 ${
                    isLatest
                      ? isDark
                        ? "border border-white/10 border-l-4 border-l-[#e08238] bg-[#121215]/90 p-7 shadow-2xl shadow-black/60 md:p-10"
                        : "border border-zinc-200/90 border-l-4 border-l-[#c96a22] bg-white p-7 shadow-lg shadow-zinc-200/50 md:p-10"
                      : isDark
                        ? "px-7 py-2 opacity-35"
                        : "px-7 py-2 opacity-40"
                  }`}
                >
                  {showSpeakers && speakerLabel && (
                    <div className="mb-3">
                      <span
                        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold md:text-sm ${speakerStyle.pill}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${speakerStyle.dot}`}
                        />
                        {speakerLabel}
                      </span>
                    </div>
                  )}

                  {/* Traditional Chinese */}
                  {seg.textZhTw && (
                    <p
                      className={`font-zh font-semibold leading-snug tracking-wide ${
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
                      } ${isDark ? "text-[#e08238]/90" : "text-[#c96a22]"}`}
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
          className={`fixed right-6 bottom-20 z-30 flex flex-col items-center gap-2 rounded-2xl border p-4 shadow-2xl backdrop-blur-xl ${
            isDark
              ? "border-white/10 bg-[#121215]/95 text-zinc-100"
              : "border-zinc-200/80 bg-white/95 text-zinc-900"
          }`}
        >
          <div className="flex w-full items-center justify-between gap-4">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#e08238]">
              Pindai Peserta
            </span>
            <button
              type="button"
              onClick={() => setShowQr(false)}
              className={`rounded-md p-1 transition cursor-pointer ${
                isDark ? "hover:bg-white/10" : "hover:bg-zinc-100"
              }`}
              aria-label="Tutup QR"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR Room ${session.roomCode}`}
            className="h-40 w-40 rounded-xl bg-white p-1.5"
          />
          <div className="text-center">
            <p className="text-[11px] opacity-60">Kode Ruangan</p>
            <p className="font-mono-code text-lg font-bold tracking-widest text-[#e08238]">
              {session.roomCode}
            </p>
          </div>
        </div>
      )}

      {/* Floating Auto-Hiding Glass Bottom Dock */}
      <div
        onMouseEnter={() => {
          hoveringToolbarRef.current = true;
          setToolbarVisible(true);
        }}
        onMouseLeave={() => {
          hoveringToolbarRef.current = false;
          revealToolbar();
        }}
        className={`fixed bottom-5 left-1/2 z-40 -translate-x-1/2 transition-all duration-300 ${
          toolbarVisible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <div
          className={`flex items-center gap-1 rounded-2xl border px-2.5 py-1.5 shadow-2xl backdrop-blur-xl sm:gap-1.5 ${
            isDark
              ? "border-white/10 bg-[#121215]/85 text-zinc-200"
              : "border-zinc-200/90 bg-white/85 text-zinc-800"
          }`}
        >
          {/* Font size */}
          <div
            className={`mr-0.5 flex items-center gap-0.5 border-r pr-1.5 ${
              isDark ? "border-white/10" : "border-zinc-200"
            }`}
          >
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.max(0, s - 1))}
              disabled={fontStep === 0}
              className="inline-flex items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition hover:bg-zinc-500/15 disabled:opacity-35 cursor-pointer"
              title="Perkecil huruf (-)"
            >
              <Minus className="h-3.5 w-3.5" />
              <span>A</span>
            </button>
            <button
              type="button"
              onClick={() => setFontStep((s) => Math.min(5, s + 1))}
              disabled={fontStep === 5}
              className="inline-flex items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition hover:bg-zinc-500/15 disabled:opacity-35 cursor-pointer"
              title="Perbesar huruf (+)"
            >
              <span>A</span>
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Toggle Pinyin */}
          <button
            type="button"
            onClick={() => setShowPinyin((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              showPinyin
                ? "border border-[#e08238]/30 bg-[#e08238]/15 text-[#e08238]"
                : "opacity-75 hover:bg-zinc-500/15"
            }`}
            title="Tampilkan/Sembunyikan Pinyin (P)"
          >
            <Type className="h-3.5 w-3.5" />
            <span>Pinyin</span>
          </button>

          {/* Toggle Speaker */}
          <button
            type="button"
            onClick={() => setShowSpeakers((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              showSpeakers
                ? "border border-[#e08238]/30 bg-[#e08238]/15 text-[#e08238]"
                : "opacity-75 hover:bg-zinc-500/15"
            }`}
            title="Tampilkan/Sembunyikan Pembicara (S)"
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Pembicara</span>
          </button>

          {/* Toggle Theme */}
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-500/15 cursor-pointer"
            title="Ubah Tema Gelap/Terang (T)"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Terang</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-zinc-700" />
                <span className="hidden sm:inline">Gelap</span>
              </>
            )}
          </button>

          {/* Toggle QR */}
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              showQr
                ? "border border-[#e08238]/30 bg-[#e08238]/15 text-[#e08238]"
                : "hover:bg-zinc-500/15"
            }`}
            title="Tampilkan QR Peserta (Q)"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">QR</span>
          </button>

          {/* Toggle Fullscreen */}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition hover:bg-zinc-500/15 cursor-pointer"
            title="Layar Penuh (F)"
          >
            {isFullscreen ? (
              <>
                <Minimize className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </>
            ) : (
              <>
                <Maximize className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Layar Penuh</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
