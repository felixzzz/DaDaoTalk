"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowDown,
  Lock,
  Minus,
  Moon,
  Plus,
  Radio,
  Square,
  Sun,
  Type,
  Unlock,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import type { SpeakerProfile } from "@/db/schema";
import {
  useSessionStream,
  type SegmentData,
  type SessionData,
  type SessionStatusUpdate,
} from "@/hooks/useSessionStream";
import { useWakeLock } from "@/hooks/useWakeLock";
import {
  pickBestVoice,
  selectSegmentSpeechPayload,
  type RoomTtsLang,
} from "@/lib/audio/room-tts";
import { getSpeakerColorById, getSpeakerColorClasses } from "@/lib/speakers";
import { BrandMark } from "@/components/BrandMark";
import { useTheme } from "@/components/ThemeProvider";

type DisplayFilter = "bilingual" | "id" | "zh";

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

export default function RoomMobilePage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params?.code ?? "").trim().toUpperCase();
  const { theme, toggleTheme } = useTheme();

  const [session, setSession] = useState<SessionData | null>(null);
  const [speakers, setSpeakers] = useState<SpeakerProfile[]>([]);
  const [initialSegments, setInitialSegments] = useState<SegmentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Audience controls
  const [filter, setFilter] = useState<DisplayFilter>("bilingual");
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [fontStep, setFontStep] = useState<number>(1); // 0..3
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  // Live Audio Translation (Web Speech API TTS)
  const [ttsSupported, setTtsSupported] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [ttsLang, setTtsLang] = useState<RoomTtsLang>("id");
  const [ttsRate, setTtsRate] = useState<number>(1.0);
  const [speakingSegId, setSpeakingSegId] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const ttsQueueRef = useRef<
    Array<{ segId: string; text: string; bcp47: "id-ID" | "zh-TW" }>
  >([]);
  const isSpeakingRef = useRef(false);
  const lastSpokenSeqRef = useRef(0);
  const ttsRateRef = useRef(ttsRate);
  ttsRateRef.current = ttsRate;

  // Keep audience phone screen awake while following live translation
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
    sessionId: session?.id ?? "",
    initialSegments,
    enabled: Boolean(session?.id),
    onStatusUpdate: handleStatusUpdate,
    onSpeakersUpdate: setSpeakers,
  });

  // Initial room lookup
  useEffect(() => {
    if (!roomCode) return;
    let active = true;
    setLoading(true);
    setError(null);

    fetch(`/api/rooms/${encodeURIComponent(roomCode)}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Ruangan tidak ditemukan.");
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
        lastSpokenSeqRef.current = loaded.reduce(
          (maxSeq, seg) => Math.max(maxSeq, seg.seq),
          0
        );
        setInitialSegments(loaded);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat ruangan.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [roomCode]);

  // Detect Web Speech API TTS support and cancel speech cleanly on unmount
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      setTtsSupported(true);
      return () => {
        ttsQueueRef.current = [];
        isSpeakingRef.current = false;
        window.speechSynthesis.cancel();
      };
    }
    return undefined;
  }, []);

  const speakNextInQueue = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    if (isSpeakingRef.current) return;

    const next = ttsQueueRef.current.shift();
    if (!next) {
      setSpeakingSegId(null);
      return;
    }

    isSpeakingRef.current = true;
    setSpeakingSegId(next.segId);

    const utterance = new SpeechSynthesisUtterance(next.text);
    utterance.lang = next.bcp47;
    utterance.rate = ttsRateRef.current;

    const bestVoice = pickBestVoice(
      window.speechSynthesis.getVoices(),
      next.bcp47 === "zh-TW" ? "zh" : "id"
    );
    if (bestVoice) {
      utterance.voice = bestVoice;
    }

    utterance.onend = () => {
      isSpeakingRef.current = false;
      speakNextInQueue();
    };
    utterance.onerror = () => {
      isSpeakingRef.current = false;
      speakNextInQueue();
    };

    window.speechSynthesis.speak(utterance);
  }, []);

  const stopAllSpeech = useCallback(() => {
    ttsQueueRef.current = [];
    isSpeakingRef.current = false;
    setSpeakingSegId(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const handleToggleTts = useCallback(() => {
    if (!ttsSupported) return;
    setTtsEnabled((prev) => {
      const next = !prev;
      if (next) {
        lastSpokenSeqRef.current = segments.reduce(
          (maxSeq, seg) => Math.max(maxSeq, seg.seq),
          0
        );
      } else {
        stopAllSpeech();
      }
      return next;
    });
  }, [segments, stopAllSpeech, ttsSupported]);

  const handleSpeakSingleSegment = useCallback(
    (seg: SegmentData) => {
      if (!ttsSupported) return;
      const payload = selectSegmentSpeechPayload(seg, ttsLang);
      if (!payload) return;
      stopAllSpeech();
      ttsQueueRef.current.push({
        segId: seg.id,
        text: payload.text,
        bcp47: payload.bcp47,
      });
      speakNextInQueue();
    },
    [speakNextInQueue, stopAllSpeech, ttsLang, ttsSupported]
  );

  // Speak newly arriving segments when Audio Translation mode is enabled
  useEffect(() => {
    if (!ttsEnabled || !ttsSupported || segments.length === 0) return;

    const fresh = segments
      .filter((s) => s.seq > lastSpokenSeqRef.current)
      .sort((a, b) => a.seq - b.seq);

    if (fresh.length === 0) return;

    lastSpokenSeqRef.current = fresh[fresh.length - 1].seq;

    for (const seg of fresh) {
      const payload = selectSegmentSpeechPayload(seg, ttsLang);
      if (!payload) continue;
      while (ttsQueueRef.current.length >= 2) {
        ttsQueueRef.current.shift();
      }
      ttsQueueRef.current.push({
        segId: seg.id,
        text: payload.text,
        bcp47: payload.bcp47,
      });
    }

    speakNextInQueue();
  }, [segments, speakNextInQueue, ttsEnabled, ttsLang, ttsSupported]);

  // Auto-scroll when new segments arrive
  useEffect(() => {
    if (autoScroll && segments.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [segments.length, autoScroll]);

  const fontSizes = useMemo(() => {
    const scales = [
      { id: "text-sm", zh: "text-base", pinyin: "text-xs" },
      { id: "text-base", zh: "text-lg", pinyin: "text-xs" },
      { id: "text-lg", zh: "text-xl", pinyin: "text-sm" },
      { id: "text-xl", zh: "text-2xl", pinyin: "text-base" },
    ];
    return scales[fontStep] ?? scales[1];
  }, [fontStep]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#c96a22] border-t-transparent" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Menghubungkan ke ruangan{" "}
            <span className="font-mono-code font-semibold text-zinc-800 dark:text-zinc-200">
              {roomCode}
            </span>
            ...
          </p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center">
          <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
            Ruangan Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {error ||
              `Kode ruangan "${roomCode}" tidak tersedia atau sudah dihapus.`}
          </p>
          <Link
            href="/"
            className="inline-block rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sticky Minimalist Mobile-First Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-3xl space-y-2.5 px-4 pt-3 pb-2.5">
          {/* Title & Status */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-zinc-900 dark:text-zinc-100">
                <BrandMark className="h-3.5 w-3.5" />
              </span>
              {session.status === "live" ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:text-zinc-400">
                  SELESAI
                </span>
              )}
              <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-base">
                {session.title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {!connected && (
                <WifiOff
                  className="h-4 w-4 text-[#c96a22] dark:text-[#e08238]"
                  aria-label="Menyambung ulang"
                />
              )}
              <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs text-zinc-700 dark:text-zinc-300">
                {session.roomCode}
              </span>
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-300 cursor-pointer"
                aria-label={
                  theme === "dark"
                    ? "Aktifkan mode terang"
                    : "Aktifkan mode gelap"
                }
                title={theme === "dark" ? "Mode Terang" : "Mode Gelap"}
              >
                {theme === "dark" ? (
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Compact Controls Bar */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            {/* Segmented Language Display Filter */}
            <div className="inline-flex shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(
                [
                  { key: "bilingual", label: "Dwibahasa" },
                  { key: "id", label: "ID" },
                  { key: "zh", label: "繁體中文" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setFilter(opt.key);
                    if (opt.key === "id") setTtsLang("id");
                    if (opt.key === "zh") setTtsLang("zh");
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    filter === opt.key
                      ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs dark:text-zinc-50"
                      : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Right compact toggles */}
            <div className="flex shrink-0 items-center gap-1.5">
              {filter !== "id" && (
                <button
                  type="button"
                  onClick={() => setShowPinyin((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    showPinyin
                      ? "border-[#c96a22]/30 bg-[#c96a22]/10 text-[#c96a22] dark:text-[#e08238]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                  }`}
                  title="Tampilkan Pinyin"
                >
                  <Type className="h-3.5 w-3.5" />
                  <span className="hidden xs:inline">Pinyin</span>
                </button>
              )}

              <div className="inline-flex items-center overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <button
                  type="button"
                  onClick={() => setFontStep((s) => Math.max(0, s - 1))}
                  disabled={fontStep === 0}
                  className="px-2 py-1 text-xs font-semibold text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-35 dark:text-zinc-300 cursor-pointer"
                  aria-label="Perkecil teks"
                >
                  <Minus className="inline h-3 w-3" />A
                </button>
                <button
                  type="button"
                  onClick={() => setFontStep((s) => Math.min(3, s + 1))}
                  disabled={fontStep === 3}
                  className="border-l border-[var(--border-subtle)] px-2 py-1 text-xs font-semibold text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-35 dark:text-zinc-300 cursor-pointer"
                  aria-label="Perbesar teks"
                >
                  A<Plus className="inline h-3 w-3" />
                </button>
              </div>

              {ttsSupported && (
                <button
                  type="button"
                  onClick={handleToggleTts}
                  className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    ttsEnabled
                      ? "border-[#c96a22]/35 bg-[#c96a22]/15 text-[#c96a22] dark:text-[#e08238]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                  }`}
                  title="Dengarkan audio terjemahan langsung (headset)"
                >
                  {ttsEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">Audio</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setAutoScroll((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  autoScroll
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                }`}
                title="Gulir otomatis ke terjemahan terbaru"
              >
                {autoScroll ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Auto</span>
              </button>
            </div>
          </div>

          {ttsSupported && ttsEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#c96a22]/25 bg-[#c96a22]/5 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-2">
                <Volume2 className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                <span className="font-medium text-zinc-700 dark:text-zinc-200">
                  Audio:
                </span>
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTtsLang("id")}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      ttsLang === "id"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    ID
                  </button>
                  <button
                    type="button"
                    onClick={() => setTtsLang("zh")}
                    className={`font-zh rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      ttsLang === "zh"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-500 dark:text-zinc-400"
                    }`}
                  >
                    繁體中文
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Kecepatan suara"
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                  className="font-mono-code rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-zinc-700 dark:text-zinc-200"
                >
                  <option value={0.9}>0.9x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.15}>1.15x</option>
                  <option value={1.3}>1.3x</option>
                </select>

                {speakingSegId && (
                  <button
                    type="button"
                    onClick={stopAllSpeech}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300 cursor-pointer"
                    title="Hentikan suara"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Scrollable Feed */}
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-4 pb-20">
        {segments.length === 0 ? (
          <div className="my-16 space-y-3 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[#c96a22] dark:text-[#e08238]">
              <Radio className="h-5 w-5 animate-pulse" />
            </div>
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              Terjemahan langsung akan muncul di sini
            </p>
            <p
              className="font-zh text-sm text-zinc-500 dark:text-zinc-400"
              lang="zh-Hant"
            >
              即時翻譯內容將會顯示於此，請稍候⋯
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {segments.map((seg, idx) => {
              const isLatest = idx === segments.length - 1;
              const speakerLabel =
                seg.speakerLabel?.trim() ||
                speakers.find((s) => s.id === seg.speakerId)?.label ||
                "";
              const speakerColor = getSpeakerColorById(speakers, seg.speakerId);
              const speakerStyle = getSpeakerColorClasses(speakerColor);
              return (
                <article
                  key={seg.id}
                  className={`rounded-2xl border bg-[var(--bg-surface)] p-4 transition-colors ${
                    isLatest
                      ? "border-[var(--border-strong)] border-l-[3px] border-l-[#c96a22]"
                      : "border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400 dark:text-zinc-500">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono-code font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
                        #{seg.seq}
                      </span>
                      {speakerLabel && (
                        <span
                          className={`inline-flex max-w-[160px] items-center gap-1 truncate rounded-full border px-2 py-0.5 text-[10px] font-semibold ${speakerStyle.pill}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${speakerStyle.dot}`}
                          />
                          <span className="truncate">{speakerLabel}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => handleSpeakSingleSegment(seg)}
                          className={`rounded-md p-1 transition-colors cursor-pointer ${
                            speakingSegId === seg.id
                              ? "bg-[#c96a22]/15 text-[#c96a22] dark:text-[#e08238]"
                              : "text-zinc-400 hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200"
                          }`}
                          title="Putar audio segmen ini"
                          aria-label="Putar audio segmen ini"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium text-zinc-600 dark:text-zinc-300">
                        {seg.detectedLang === "zh-TW"
                          ? "繁中"
                          : seg.detectedLang === "mixed"
                            ? "ID/繁中"
                            : "ID"}
                      </span>
                      <span className="font-mono-code tabular-nums">
                        {formatTime(seg.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {(filter === "bilingual" || filter === "zh") &&
                      seg.textZhTw && (
                        <p
                          className={`font-zh ${fontSizes.zh} font-semibold leading-relaxed text-zinc-900 dark:text-zinc-50`}
                          lang="zh-Hant"
                        >
                          {seg.textZhTw}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "zh") &&
                      showPinyin &&
                      seg.pinyin && (
                        <p
                          className={`${fontSizes.pinyin} leading-relaxed text-[#c96a22]/90 dark:text-[#e08238]/90`}
                        >
                          {seg.pinyin}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "id") &&
                      seg.textId && (
                        <p
                          className={`${fontSizes.id} leading-relaxed text-zinc-700 dark:text-zinc-300 ${
                            filter === "bilingual"
                              ? "border-t border-[var(--border-subtle)] pt-2"
                              : ""
                          }`}
                        >
                          {seg.textId}
                        </p>
                      )}
                  </div>
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* Jump to latest button when autoScroll is off */}
      {!autoScroll && segments.length > 3 && (
        <button
          type="button"
          onClick={() => {
            setAutoScroll(true);
            bottomRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "end",
            });
          }}
          className="fixed right-5 bottom-5 z-30 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
        >
          <ArrowDown className="h-4 w-4" />
          Ke Terbaru
        </button>
      )}
    </div>
  );
}
