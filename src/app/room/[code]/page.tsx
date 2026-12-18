"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowDown,
  Lock,
  Minus,
  Plus,
  Radio,
  Type,
  Unlock,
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
import { getSpeakerColorById, getSpeakerColorClasses } from "@/lib/speakers";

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

  const bottomRef = useRef<HTMLDivElement | null>(null);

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
      <div className="min-h-screen bg-[#fafafa] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-7 h-7 border-2 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-zinc-500">
            Menghubungkan ke ruangan{" "}
            <span className="font-mono font-semibold text-zinc-800">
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
      <div className="min-h-screen bg-[#fafafa] flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-zinc-200/80 p-6 text-center space-y-4 shadow-xs">
          <h1 className="text-base font-semibold text-zinc-900">
            Ruangan Tidak Ditemukan
          </h1>
          <p className="text-sm text-zinc-500">
            {error ||
              `Kode ruangan "${roomCode}" tidak tersedia atau sudah dihapus.`}
          </p>
          <Link
            href="/"
            className="inline-block px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafafa] text-zinc-900 flex flex-col">
      {/* Sticky Minimalist Mobile-First Header */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-zinc-200/80">
        <div className="max-w-3xl mx-auto px-4 pt-3 pb-2.5 space-y-2.5">
          {/* Title & Status */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              {session.status === "live" ? (
                <span className="shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-600">
                  SELESAI
                </span>
              )}
              <h1 className="text-sm sm:text-base font-semibold text-zinc-900 truncate tracking-tight">
                {session.title}
              </h1>
            </div>

            <div className="shrink-0 flex items-center gap-2">
              {!connected && (
                <WifiOff
                  className="w-4 h-4 text-amber-600"
                  aria-label="Menyambung ulang"
                />
              )}
              <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 border border-zinc-200/80">
                {session.roomCode}
              </span>
            </div>
          </div>

          {/* Compact Controls Bar */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            {/* Segmented Language Display Filter */}
            <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 border border-zinc-200/70 shrink-0">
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
                  onClick={() => setFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                    filter === opt.key
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Right compact toggles */}
            <div className="flex items-center gap-1.5 shrink-0">
              {filter !== "id" && (
                <button
                  type="button"
                  onClick={() => setShowPinyin((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition ${
                    showPinyin
                      ? "bg-amber-50 border-amber-200/80 text-amber-800"
                      : "bg-white border-zinc-200/80 text-zinc-500 hover:text-zinc-800"
                  }`}
                  title="Tampilkan Pinyin"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Pinyin</span>
                </button>
              )}

              <div className="inline-flex items-center rounded-lg border border-zinc-200/80 bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setFontStep((s) => Math.max(0, s - 1))}
                  disabled={fontStep === 0}
                  className="px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-35 transition"
                  aria-label="Perkecil teks"
                >
                  <Minus className="w-3 h-3 inline" />A
                </button>
                <button
                  type="button"
                  onClick={() => setFontStep((s) => Math.min(3, s + 1))}
                  disabled={fontStep === 3}
                  className="px-2 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 border-l border-zinc-200/80 disabled:opacity-35 transition"
                  aria-label="Perbesar teks"
                >
                  A<Plus className="w-3 h-3 inline" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setAutoScroll((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition ${
                  autoScroll
                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                    : "bg-white border-zinc-200/80 text-zinc-500 hover:text-zinc-800"
                }`}
                title="Gulir otomatis ke terjemahan terbaru"
              >
                {autoScroll ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Auto</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Scrollable Feed */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-4 pb-20">
        {segments.length === 0 ? (
          <div className="my-16 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-white border border-zinc-200/80 text-amber-600 flex items-center justify-center mx-auto shadow-xs">
              <Radio className="w-5 h-5 animate-pulse" />
            </div>
            <p className="text-sm font-medium text-zinc-700">
              Terjemahan langsung akan muncul di sini
            </p>
            <p className="text-sm text-zinc-500 font-zh" lang="zh-Hant">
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
                  className={`rounded-xl p-4 bg-white border transition ${
                    isLatest
                      ? "border-amber-300/90 ring-1 ring-amber-200/50 shadow-xs"
                      : "border-zinc-200/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono tabular-nums font-medium text-zinc-500">
                        #{seg.seq}
                      </span>
                      {speakerLabel && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border truncate max-w-[160px] ${speakerStyle.pill}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${speakerStyle.dot}`}
                          />
                          <span className="truncate">{speakerLabel}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-medium">
                        {seg.detectedLang === "zh-TW"
                          ? "繁中"
                          : seg.detectedLang === "mixed"
                            ? "ID/繁中"
                            : "ID"}
                      </span>
                      <span className="tabular-nums">
                        {formatTime(seg.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {(filter === "bilingual" || filter === "zh") &&
                      seg.textZhTw && (
                        <p
                          className={`${fontSizes.zh} font-semibold text-zinc-900 leading-relaxed font-zh`}
                          lang="zh-Hant"
                        >
                          {seg.textZhTw}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "zh") &&
                      showPinyin &&
                      seg.pinyin && (
                        <p
                          className={`${fontSizes.pinyin} text-amber-700/85 leading-relaxed`}
                        >
                          {seg.pinyin}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "id") &&
                      seg.textId && (
                        <p
                          className={`${fontSizes.id} text-zinc-700 leading-relaxed ${
                            filter === "bilingual"
                              ? "pt-2 border-t border-zinc-100"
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
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-amber-600 text-white text-xs font-semibold shadow-lg hover:bg-amber-700 transition"
        >
          <ArrowDown className="w-4 h-4" />
          Ke Terbaru
        </button>
      )}
    </div>
  );
}
