"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowDown,
  Minus,
  Plus,
  Radio,
  Type,
  WifiOff,
  Lock,
  Unlock,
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

type DisplayFilter = "bilingual" | "id" | "zh";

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

export default function RoomMobilePage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params?.code ?? "").trim().toUpperCase();

  const [session, setSession] = useState<SessionData | null>(null);
  const [segments, setSegments] = useState<SegmentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  // Audience controls
  const [filter, setFilter] = useState<DisplayFilter>("bilingual");
  const [showPinyin, setShowPinyin] = useState<boolean>(true);
  const [fontStep, setFontStep] = useState<number>(1); // 0..3
  const [autoScroll, setAutoScroll] = useState<boolean>(true);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (segments.length > 0) {
      lastSeqRef.current = segments[segments.length - 1].seq;
    }
  }, [segments]);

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
        const initial: SegmentData[] = Array.isArray(data.segments)
          ? data.segments
          : [];
        setSegments(initial);
        if (initial.length > 0) {
          lastSeqRef.current = initial[initial.length - 1].seq;
        }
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

  // Subscribe to SSE stream once session.id is known
  useEffect(() => {
    if (!session?.id) return;
    const url = `/api/sessions/${encodeURIComponent(session.id)}/stream?afterSeq=${lastSeqRef.current}`;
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
        // ignore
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
  }, [session?.id]);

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
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-4 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">
            Menghubungkan ke ruangan <span className="font-mono font-bold">{roomCode}</span>...
          </p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-stone-200 p-6 text-center space-y-4 shadow-sm">
          <h1 className="text-lg font-semibold text-slate-900">
            Ruangan Tidak Ditemukan
          </h1>
          <p className="text-sm text-slate-600">
            {error || `Kode ruangan "${roomCode}" tidak tersedia atau sudah dihapus.`}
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
    <div className="min-h-screen bg-stone-50 text-slate-900 flex flex-col">
      {/* Sticky Mobile-First Header */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-stone-200 shadow-xs">
        <div className="max-w-3xl mx-auto px-4 pt-3 pb-2.5 space-y-2.5">
          {/* Title & Status */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              {session.status === "live" ? (
                <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LIVE
                </span>
              ) : (
                <span className="shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-200 text-slate-600">
                  SELESAI
                </span>
              )}
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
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
              <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                {session.roomCode}
              </span>
            </div>
          </div>

          {/* Compact Controls Bar */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
            {/* Language Display Filter */}
            <div className="inline-flex rounded-xl bg-stone-100 p-0.5 border border-stone-200 shrink-0">
              {(
                [
                  { key: "bilingual", label: "Dwibahasa" },
                  { key: "id", label: "Indonesia" },
                  { key: "zh", label: "繁體中文" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setFilter(opt.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    filter === opt.key
                      ? "bg-white text-amber-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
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
                  onClick={() => setShowPinyin((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition ${
                    showPinyin
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "bg-white border-stone-200 text-slate-500"
                  }`}
                  title="Tampilkan Pinyin"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">Pinyin</span>
                </button>
              )}

              <div className="inline-flex items-center rounded-lg border border-stone-200 bg-white overflow-hidden">
                <button
                  onClick={() => setFontStep((s) => Math.max(0, s - 1))}
                  disabled={fontStep === 0}
                  className="px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-stone-100 disabled:opacity-35"
                  aria-label="Perkecil teks"
                >
                  <Minus className="w-3 h-3 inline" />A
                </button>
                <button
                  onClick={() => setFontStep((s) => Math.min(3, s + 1))}
                  disabled={fontStep === 3}
                  className="px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-stone-100 border-l border-stone-200 disabled:opacity-35"
                  aria-label="Perbesar teks"
                >
                  A<Plus className="w-3 h-3 inline" />
                </button>
              </div>

              <button
                onClick={() => setAutoScroll((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition ${
                  autoScroll
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-white border-stone-200 text-slate-500"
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
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Radio className="w-6 h-6 animate-pulse" />
            </div>
            <p className="text-base font-medium text-slate-700">
              Terjemahan langsung akan muncul di sini
            </p>
            <p className="text-sm text-slate-500" lang="zh-Hant">
              即時翻譯內容將會顯示於此，請稍候⋯
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {segments.map((seg, idx) => {
              const isLatest = idx === segments.length - 1;
              return (
                <article
                  key={seg.id}
                  className={`rounded-2xl p-4 bg-white border transition ${
                    isLatest
                      ? "border-amber-300 ring-1 ring-amber-200/70 shadow-sm"
                      : "border-stone-200/90"
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2">
                    <span className="font-mono font-medium text-slate-500">
                      #{seg.seq}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 text-slate-600 font-medium">
                        {seg.detectedLang === "zh-TW"
                          ? "繁中"
                          : seg.detectedLang === "mixed"
                          ? "ID/繁中"
                          : "ID"}
                      </span>
                      <span>{formatTime(seg.createdAt)}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {(filter === "bilingual" || filter === "zh") &&
                      seg.textZhTw && (
                        <p
                          className={`${fontSizes.zh} font-semibold text-slate-900 leading-relaxed`}
                          lang="zh-Hant"
                        >
                          {seg.textZhTw}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "zh") &&
                      showPinyin &&
                      seg.pinyin && (
                        <p
                          className={`${fontSizes.pinyin} text-amber-700/90 leading-relaxed`}
                        >
                          {seg.pinyin}
                        </p>
                      )}

                    {(filter === "bilingual" || filter === "id") &&
                      seg.textId && (
                        <p
                          className={`${fontSizes.id} text-slate-700 leading-relaxed ${
                            filter === "bilingual"
                              ? "pt-1.5 border-t border-stone-100"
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
