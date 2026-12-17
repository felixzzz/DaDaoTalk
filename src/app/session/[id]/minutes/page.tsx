"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  FileText,
  Loader2,
  MessageCircle,
  Printer,
  Sparkles,
} from "lucide-react";
import type {
  ActionItem,
  BilingualItem,
  DetectedLanguage,
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";
import {
  buildMinutesMarkdown,
  buildMinutesWhatsAppText,
} from "@/lib/export/markdown";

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

interface MinutesData {
  id: string;
  sessionId: string;
  summaryId: string;
  summaryZhTw: string;
  keyPoints: BilingualItem[];
  decisions: BilingualItem[];
  actionItems: ActionItem[];
  rawMarkdown: string;
  updatedAt: string;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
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

export default function SessionMinutesPage() {
  const params = useParams<{ id: string }>();
  const sessionId = params?.id ?? "";

  const [session, setSession] = useState<SessionData | null>(null);
  const [segments, setSegments] = useState<SegmentData[]>([]);
  const [minutes, setMinutes] = useState<MinutesData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [waCopied, setWaCopied] = useState(false);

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
        setSegments(Array.isArray(data.segments) ? data.segments : []);
        setMinutes(data.minutes ?? null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Gagal memuat data.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [sessionId]);

  const handleGenerateMinutes = async () => {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/minutes`,
        {
          method: "POST",
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGenError(
          data.error || "Gagal membuat notulensi dwibahasa dengan AI."
        );
        return;
      }
      setMinutes(data.minutes ?? data);
    } catch (err: unknown) {
      setGenError(
        err instanceof Error ? err.message : "Gagal menghubungi server AI."
      );
    } finally {
      setGenerating(false);
    }
  };

  const exportPayload = useMemo(() => {
    if (!session || !minutes) return null;
    return {
      title: session.title,
      mode: session.mode,
      roomCode: session.roomCode,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      contextNotes: session.contextNotes,
      summaryId: minutes.summaryId,
      summaryZhTw: minutes.summaryZhTw,
      keyPoints: minutes.keyPoints ?? [],
      decisions: minutes.decisions ?? [],
      actionItems: minutes.actionItems ?? [],
      segments: segments.map((s) => ({
        seq: s.seq,
        textId: s.textId,
        textZhTw: s.textZhTw,
        pinyin: s.pinyin,
        createdAt: s.createdAt,
      })),
    };
  }, [session, minutes, segments]);

  const handleDownloadMarkdown = () => {
    if (!exportPayload || !session) return;
    const md = buildMinutesMarkdown(exportPayload);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `notulensi-${session.roomCode.toLowerCase()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyWhatsApp = async () => {
    if (!exportPayload) return;
    const text = buildMinutesWhatsAppText(exportPayload);
    try {
      await navigator.clipboard.writeText(text);
      setWaCopied(true);
      setTimeout(() => setWaCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-8">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-600 mx-auto" />
          <p className="text-sm text-slate-600">Memuat Notulensi Sesi...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">
          Sesi Tidak Ditemukan
        </h1>
        <p className="text-sm text-slate-600">{error}</p>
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

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Navigation & Export Toolbar (hidden on print) */}
      <div className="no-print bg-white rounded-2xl border border-stone-200 p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href={`/session/${session.id}`}
            className="p-2 rounded-xl border border-stone-200 text-slate-600 hover:bg-stone-100 shrink-0"
            title="Kembali ke Operator Studio"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 truncate">
              Notulensi Dwibahasa • 雙語會議記錄
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {session.title} • {segments.length} segmen transkrip
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleGenerateMinutes()}
            disabled={generating || segments.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Menyusun Notulensi AI...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {minutes
                  ? "Perbarui Notulensi Dwibahasa"
                  : "Buat Notulensi Dwibahasa"}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Export Bar (shown when minutes exist) */}
      {minutes && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-stone-100/80 border border-stone-200 rounded-2xl px-4 py-3">
          <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
            Ekspor & Bagikan
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/sessions/${encodeURIComponent(session.id)}/export/docx`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-slate-800 hover:bg-stone-50 transition"
            >
              <Download className="w-3.5 h-3.5 text-sky-700" />
              Download Word (.docx)
            </a>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-slate-800 hover:bg-stone-50 transition"
            >
              <FileDown className="w-3.5 h-3.5 text-slate-700" />
              Download Markdown (.md)
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-slate-800 hover:bg-stone-50 transition"
            >
              <Printer className="w-3.5 h-3.5 text-amber-700" />
              Cetak / Simpan PDF
            </button>

            <button
              type="button"
              onClick={() => void handleCopyWhatsApp()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
            >
              {waCopied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Tersalin untuk WhatsApp!
                </>
              ) : (
                <>
                  <MessageCircle className="w-3.5 h-3.5" />
                  Salin untuk WhatsApp
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Error banner */}
      {genError && (
        <div className="no-print rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center gap-2 text-sm text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{genError}</span>
        </div>
      )}

      {/* Document Header (visible on screen & print) */}
      <article className="bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 shadow-xs space-y-8">
        <header className="border-b border-stone-200 pb-5 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-700 font-semibold uppercase tracking-wider">
            <span>
              {session.mode === "mimbar"
                ? "Notulensi Mimbar / Ceramah • 講道記錄"
                : "Notulensi Rapat • 會議記錄"}
            </span>
            <span>•</span>
            <span className="font-mono">KODE: {session.roomCode}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {session.title}
          </h2>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
            <span>Tanggal: {formatDateTime(session.createdAt)}</span>
            {minutes?.updatedAt && (
              <span>Diperbarui: {formatDateTime(minutes.updatedAt)}</span>
            )}
          </div>
          {session.contextNotes && (
            <p className="text-xs text-slate-600 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 mt-2">
              <strong>Konteks:</strong> {session.contextNotes}
            </p>
          )}
        </header>

        {!minutes ? (
          <div className="py-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
              <FileText className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-slate-800">
                Notulensi Dwibahasa Belum Dibuat
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {segments.length === 0
                  ? "Belum ada transkrip pada sesi ini. Rekam atau tambahkan segmen di Operator Studio terlebih dahulu."
                  : `Tersedia ${segments.length} segmen transkrip. Klik tombol "Buat Notulensi Dwibahasa" di atas untuk merangkum otomatis dengan AI.`}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* 1. Ringkasan Eksekutif */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
                1. Ringkasan Eksekutif / 摘要總結
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl bg-stone-50 border border-stone-200 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Bahasa Indonesia
                  </p>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {minutes.summaryId || "-"}
                  </p>
                </div>
                <div className="rounded-xl bg-amber-50/40 border border-amber-200/70 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800/80">
                    繁體中文
                  </p>
                  <p
                    className="text-sm text-slate-900 leading-relaxed whitespace-pre-line"
                    lang="zh-Hant"
                  >
                    {minutes.summaryZhTw || "-"}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Poin Pembahasan Utama */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
                2. Poin Pembahasan Utama / 重點討論事項
              </h3>
              {minutes.keyPoints.length === 0 ? (
                <p className="text-sm text-slate-500 italic">
                  Tidak ada poin pembahasan tercatat.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {minutes.keyPoints.map((kp, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-stone-200 p-3.5"
                    >
                      <div className="flex gap-2.5 text-sm text-slate-800">
                        <span className="font-mono text-xs font-bold text-amber-700 mt-0.5">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{kp.id}</span>
                      </div>
                      <div
                        className="text-sm text-slate-900 leading-relaxed md:border-l md:border-stone-200 md:pl-3"
                        lang="zh-Hant"
                      >
                        {kp.zhTw}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Keputusan Rapat */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
                3. Keputusan Rapat / 會議決議
              </h3>
              {minutes.decisions.length === 0 ? (
                <p className="text-sm text-slate-500 italic">
                  Tidak ada keputusan khusus tercatat.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {minutes.decisions.map((dec, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-stone-200 p-3.5 bg-stone-50/50"
                    >
                      <div className="flex gap-2.5 text-sm text-slate-800">
                        <span className="font-mono text-xs font-bold text-emerald-700 mt-0.5">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{dec.id}</span>
                      </div>
                      <div
                        className="text-sm text-slate-900 leading-relaxed md:border-l md:border-stone-200 md:pl-3"
                        lang="zh-Hant"
                      >
                        {dec.zhTw}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Daftar Tindak Lanjut / Action Items */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 border-l-4 border-amber-500 pl-3">
                4. Daftar Tindak Lanjut / 待辦事項 (Action Items)
              </h3>
              {minutes.actionItems.length === 0 ? (
                <p className="text-sm text-slate-500 italic">
                  Tidak ada daftar tindak lanjut tercatat.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-stone-200">
                  <table className="w-full text-left text-sm border-collapse">
                    <thead>
                      <tr className="bg-stone-100 text-xs uppercase tracking-wider text-slate-600 border-b border-stone-200">
                        <th className="py-2.5 px-3 font-semibold">#</th>
                        <th className="py-2.5 px-3 font-semibold">
                          Tugas (Bahasa Indonesia)
                        </th>
                        <th className="py-2.5 px-3 font-semibold">
                          任務內容 (繁體中文)
                        </th>
                        <th className="py-2.5 px-3 font-semibold">PIC</th>
                        <th className="py-2.5 px-3 font-semibold">Tenggat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {minutes.actionItems.map((item, i) => (
                        <tr key={i} className="align-top">
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-500">
                            {i + 1}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            {item.taskId}
                          </td>
                          <td
                            className="py-2.5 px-3 text-slate-900"
                            lang="zh-Hant"
                          >
                            {item.taskZhTw}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                            {item.pic || "-"}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {item.deadline || "-"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {/* 5. Lampiran Transkrip Lengkap Ber-timestamp (collapsible on screen, always expanded on print) */}
        <section className="pt-4 border-t border-stone-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 border-l-4 border-stone-400 pl-3">
              Lampiran: Transkrip Lengkap ({segments.length} segmen) / 完整逐字稿
            </h3>
            <button
              type="button"
              onClick={() => setTranscriptOpen((v) => !v)}
              className="no-print inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-slate-700 hover:bg-stone-100 transition"
            >
              {transcriptOpen ? (
                <>
                  Sembunyikan
                  <ChevronUp className="w-4 h-4" />
                </>
              ) : (
                <>
                  Tampilkan Transkrip
                  <ChevronDown className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

          <div
            className={`${
              transcriptOpen ? "block" : "hidden print:block"
            } space-y-2.5`}
          >
            {segments.length === 0 ? (
              <p className="text-sm text-slate-500 italic">
                Belum ada segmen transkrip.
              </p>
            ) : (
              segments.map((seg) => (
                <div
                  key={seg.id}
                  className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-stone-200 p-3 text-xs sm:text-sm"
                >
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-slate-400">
                      #{seg.seq} • {formatTime(seg.createdAt)}
                    </div>
                    <p className="text-slate-800 leading-relaxed">
                      {seg.textId}
                    </p>
                  </div>
                  <div
                    className="space-y-1 md:border-l md:border-stone-200 md:pl-3"
                    lang="zh-Hant"
                  >
                    <p className="text-slate-900 font-medium leading-relaxed">
                      {seg.textZhTw}
                    </p>
                    {seg.pinyin && (
                      <p className="text-xs text-amber-700/80">{seg.pinyin}</p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </article>
    </div>
  );
}
