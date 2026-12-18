"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileDown,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  X,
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
  speakerId?: string;
  speakerLabel?: string;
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

  // Edit Notulensi state
  const [isEditing, setIsEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const [draftSummaryId, setDraftSummaryId] = useState("");
  const [draftSummaryZhTw, setDraftSummaryZhTw] = useState("");
  const [draftKeyPoints, setDraftKeyPoints] = useState<BilingualItem[]>([]);
  const [draftDecisions, setDraftDecisions] = useState<BilingualItem[]>([]);
  const [draftActionItems, setDraftActionItems] = useState<ActionItem[]>([]);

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

  const startEditing = () => {
    if (!minutes) return;
    setDraftSummaryId(minutes.summaryId ?? "");
    setDraftSummaryZhTw(minutes.summaryZhTw ?? "");
    setDraftKeyPoints(
      (minutes.keyPoints ?? []).map((kp) => ({ id: kp.id, zhTw: kp.zhTw }))
    );
    setDraftDecisions(
      (minutes.decisions ?? []).map((d) => ({ id: d.id, zhTw: d.zhTw }))
    );
    setDraftActionItems(
      (minutes.actionItems ?? []).map((a) => ({
        taskId: a.taskId,
        taskZhTw: a.taskZhTw,
        pic: a.pic ?? "",
        deadline: a.deadline ?? "",
      }))
    );
    setGenError(null);
    setEditNotice(null);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setGenError(null);
  };

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    setGenError(null);
    setEditNotice(null);
    try {
      const cleanedKeyPoints = draftKeyPoints.filter(
        (kp) => kp.id.trim() || kp.zhTw.trim()
      );
      const cleanedDecisions = draftDecisions.filter(
        (dec) => dec.id.trim() || dec.zhTw.trim()
      );
      const cleanedActionItems = draftActionItems.filter(
        (item) =>
          item.taskId.trim() ||
          item.taskZhTw.trim() ||
          item.pic.trim() ||
          item.deadline.trim()
      );

      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/minutes`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            summaryId: draftSummaryId.trim(),
            summaryZhTw: draftSummaryZhTw.trim(),
            keyPoints: cleanedKeyPoints,
            decisions: cleanedDecisions,
            actionItems: cleanedActionItems,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGenError(data.error || "Gagal menyimpan perubahan notulensi.");
        return;
      }
      setMinutes(data.minutes ?? data);
      setIsEditing(false);
      setEditNotice("Perubahan notulensi berhasil disimpan.");
    } catch (err: unknown) {
      setGenError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan jaringan saat menyimpan notulensi."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleGenerateMinutes = async () => {
    setGenerating(true);
    setGenError(null);
    setEditNotice(null);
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
      setIsEditing(false);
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
        speakerLabel: s.speakerLabel,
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
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="space-y-3 text-center">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-amber-600" />
          <p className="text-sm text-zinc-500">Memuat Notulensi Sesi...</p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-zinc-900">
          Sesi Tidak Ditemukan
        </h1>
        <p className="text-sm text-zinc-600">{error}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:py-10">
      {/* Top Navigation & Primary Actions (hidden on print) */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-xl border border-zinc-200/80 bg-white p-4 shadow-xs md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/session/${session.id}`}
            className="shrink-0 rounded-lg border border-zinc-200/80 p-2 text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            title="Kembali ke Operator Studio"
            aria-label="Kembali ke Operator Studio"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900">
              Notulensi Dwibahasa{" "}
              <span className="font-zh font-normal text-zinc-400">
                · 雙語會議記錄
              </span>
            </h1>
            <p className="truncate text-xs text-zinc-500 tabular-nums">
              {session.title} · {segments.length} segmen transkrip
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {minutes && !isEditing && (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            >
              <Edit3 className="h-3.5 w-3.5 text-zinc-400" />
              Edit Notulensi
            </button>
          )}

          {isEditing ? (
            <>
              <button
                type="button"
                onClick={cancelEditing}
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-amber-700 disabled:opacity-60"
              >
                {savingEdit ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Simpan Perubahan
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerateMinutes()}
              disabled={generating || segments.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-amber-700 disabled:opacity-50"
            >
              {generating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun Notulensi AI...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {minutes
                    ? "Perbarui Notulensi Dwibahasa"
                    : "Buat Notulensi Dwibahasa"}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Export Bar (shown when minutes exist and not editing) */}
      {minutes && !isEditing && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white px-4 py-3 shadow-xs">
          <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Ekspor &amp; Bagikan
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/sessions/${encodeURIComponent(session.id)}/export/docx`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            >
              <Download className="h-3.5 w-3.5 text-zinc-400" />
              Download Word (.docx)
            </a>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            >
              <FileDown className="h-3.5 w-3.5 text-zinc-400" />
              Download Markdown (.md)
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            >
              <Printer className="h-3.5 w-3.5 text-zinc-400" />
              Cetak / Simpan PDF
            </button>

            <button
              type="button"
              onClick={() => void handleCopyWhatsApp()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800"
            >
              {waCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Tersalin untuk WhatsApp!
                </>
              ) : (
                <>
                  <MessageCircle className="h-3.5 w-3.5" />
                  Salin untuk WhatsApp
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Feedback banners */}
      {editNotice && (
        <div className="no-print flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {editNotice}
          </span>
          <button
            type="button"
            onClick={() => setEditNotice(null)}
            className="rounded p-1 opacity-70 hover:opacity-100"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {genError && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          <span>{genError}</span>
        </div>
      )}

      {/* Editorial Document Surface (visible on screen & print) */}
      <article className="space-y-10 rounded-xl border border-zinc-200/80 bg-white p-6 shadow-xs sm:p-10">
        <header className="space-y-2.5 border-b border-zinc-200/80 pb-6">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
            <span className="font-zh">
              {session.mode === "mimbar"
                ? "Notulensi Mimbar / Ceramah · 講道記錄"
                : "Notulensi Rapat · 會議記錄"}
            </span>
            <span>·</span>
            <span className="font-mono text-zinc-500">
              KODE: {session.roomCode}
            </span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
            {session.title}
          </h2>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-500 tabular-nums">
            <span>Tanggal: {formatDateTime(session.createdAt)}</span>
            {minutes?.updatedAt && (
              <span>Diperbarui: {formatDateTime(minutes.updatedAt)}</span>
            )}
          </div>
          {session.contextNotes && (
            <p className="mt-3 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-600">
              <strong className="font-medium text-zinc-800">Konteks:</strong>{" "}
              {session.contextNotes}
            </p>
          )}
        </header>

        {!minutes ? (
          <div className="space-y-4 py-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-400">
              <FileText className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-900">
                Notulensi Dwibahasa Belum Dibuat
              </p>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-zinc-500">
                {segments.length === 0
                  ? "Belum ada transkrip pada sesi ini. Rekam atau tambahkan segmen di Operator Studio terlebih dahulu."
                  : `Tersedia ${segments.length} segmen transkrip. Klik tombol "Buat Notulensi Dwibahasa" di atas untuk merangkum otomatis dengan AI.`}
              </p>
            </div>
          </div>
        ) : isEditing ? (
          /* Inline Edit Mode */
          <div className="space-y-8">
            {/* 1. Edit Ringkasan Eksekutif */}
            <section className="space-y-3">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                1. Ringkasan Eksekutif{" "}
                <span className="font-zh font-normal text-zinc-400">
                  / 摘要總結
                </span>
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-summary-id"
                    className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500"
                  >
                    Bahasa Indonesia
                  </label>
                  <textarea
                    id="edit-summary-id"
                    rows={5}
                    value={draftSummaryId}
                    onChange={(e) => setDraftSummaryId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-summary-zh"
                    className="font-zh block text-[11px] font-medium uppercase tracking-wider text-zinc-500"
                  >
                    繁體中文
                  </label>
                  <textarea
                    id="edit-summary-zh"
                    rows={5}
                    lang="zh-Hant"
                    value={draftSummaryZhTw}
                    onChange={(e) => setDraftSummaryZhTw(e.target.value)}
                    className="font-zh mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
                  />
                </div>
              </div>
            </section>

            {/* 2. Edit Poin Pembahasan Utama */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                  2. Poin Pembahasan Utama{" "}
                  <span className="font-zh font-normal text-zinc-400">
                    / 重點討論事項
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftKeyPoints((prev) => [...prev, { id: "", zhTw: "" }])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Poin
                </button>
              </div>

              {draftKeyPoints.length === 0 ? (
                <p className="text-xs italic text-zinc-400">
                  Belum ada poin pembahasan. Klik &ldquo;Tambah Poin&rdquo;.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draftKeyPoints.map((kp, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3 md:grid-cols-[1fr_1fr_auto]"
                    >
                      <textarea
                        rows={2}
                        value={kp.id}
                        placeholder="Poin pembahasan (Bahasa Indonesia)"
                        onChange={(e) =>
                          setDraftKeyPoints((prev) =>
                            prev.map((item, idx) =>
                              idx === i ? { ...item, id: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        lang="zh-Hant"
                        value={kp.zhTw}
                        placeholder="重點討論事項 (繁體中文)"
                        onChange={(e) =>
                          setDraftKeyPoints((prev) =>
                            prev.map((item, idx) =>
                              idx === i
                                ? { ...item, zhTw: e.target.value }
                                : item
                            )
                          )
                        }
                        className="font-zh w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftKeyPoints((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        title="Hapus poin"
                        aria-label={`Hapus poin ${i + 1}`}
                        className="self-start rounded-lg p-2 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Edit Keputusan Rapat */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                  3. Keputusan Rapat{" "}
                  <span className="font-zh font-normal text-zinc-400">
                    / 會議決議
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftDecisions((prev) => [...prev, { id: "", zhTw: "" }])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Keputusan
                </button>
              </div>

              {draftDecisions.length === 0 ? (
                <p className="text-xs italic text-zinc-400">
                  Belum ada keputusan. Klik &ldquo;Tambah Keputusan&rdquo;.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draftDecisions.map((dec, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3 md:grid-cols-[1fr_1fr_auto]"
                    >
                      <textarea
                        rows={2}
                        value={dec.id}
                        placeholder="Keputusan rapat (Bahasa Indonesia)"
                        onChange={(e) =>
                          setDraftDecisions((prev) =>
                            prev.map((item, idx) =>
                              idx === i ? { ...item, id: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        lang="zh-Hant"
                        value={dec.zhTw}
                        placeholder="會議決議 (繁體中文)"
                        onChange={(e) =>
                          setDraftDecisions((prev) =>
                            prev.map((item, idx) =>
                              idx === i
                                ? { ...item, zhTw: e.target.value }
                                : item
                            )
                          )
                        }
                        className="font-zh w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftDecisions((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        title="Hapus keputusan"
                        aria-label={`Hapus keputusan ${i + 1}`}
                        className="self-start rounded-lg p-2 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 4. Edit Daftar Tindak Lanjut */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                  4. Daftar Tindak Lanjut{" "}
                  <span className="font-zh font-normal text-zinc-400">
                    / 待辦事項 (Action Items)
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftActionItems((prev) => [
                      ...prev,
                      { taskId: "", taskZhTw: "", pic: "", deadline: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Tugas
                </button>
              </div>

              {draftActionItems.length === 0 ? (
                <p className="text-xs italic text-zinc-400">
                  Belum ada tindak lanjut. Klik &ldquo;Tambah Tugas&rdquo;.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {draftActionItems.map((item, i) => (
                    <div
                      key={i}
                      className="grid grid-cols-1 gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3 md:grid-cols-[1.2fr_1.2fr_0.7fr_0.7fr_auto]"
                    >
                      <input
                        type="text"
                        value={item.taskId}
                        placeholder="Tugas (Bahasa Indonesia)"
                        onChange={(e) =>
                          setDraftActionItems((prev) =>
                            prev.map((row, idx) =>
                              idx === i
                                ? { ...row, taskId: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        lang="zh-Hant"
                        value={item.taskZhTw}
                        placeholder="任務內容 (繁體中文)"
                        onChange={(e) =>
                          setDraftActionItems((prev) =>
                            prev.map((row, idx) =>
                              idx === i
                                ? { ...row, taskZhTw: e.target.value }
                                : row
                            )
                          )
                        }
                        className="font-zh w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={item.pic}
                        placeholder="PIC"
                        onChange={(e) =>
                          setDraftActionItems((prev) =>
                            prev.map((row, idx) =>
                              idx === i ? { ...row, pic: e.target.value } : row
                            )
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={item.deadline}
                        placeholder="Tenggat"
                        onChange={(e) =>
                          setDraftActionItems((prev) =>
                            prev.map((row, idx) =>
                              idx === i
                                ? { ...row, deadline: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-amber-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftActionItems((prev) =>
                            prev.filter((_, idx) => idx !== i)
                          )
                        }
                        title="Hapus tugas"
                        aria-label={`Hapus tugas ${i + 1}`}
                        className="self-center rounded-lg p-2 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Clean Editorial Read View */
          <div className="space-y-10">
            {/* 1. Ringkasan Eksekutif */}
            <section className="space-y-3.5">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                1. Ringkasan Eksekutif{" "}
                <span className="font-zh font-normal text-zinc-400">
                  / 摘要總結
                </span>
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Bahasa Indonesia
                  </p>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-800">
                    {minutes.summaryId || "-"}
                  </p>
                </div>
                <div className="space-y-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-5">
                  <p className="font-zh text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    繁體中文
                  </p>
                  <p
                    className="font-zh whitespace-pre-line text-sm leading-relaxed text-zinc-900"
                    lang="zh-Hant"
                  >
                    {minutes.summaryZhTw || "-"}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Poin Pembahasan Utama */}
            <section className="space-y-3.5">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                2. Poin Pembahasan Utama{" "}
                <span className="font-zh font-normal text-zinc-400">
                  / 重點討論事項
                </span>
              </h3>
              {minutes.keyPoints.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada poin pembahasan tercatat.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80">
                  {minutes.keyPoints.map((kp, i) => (
                    <div
                      key={i}
                      className="print-avoid-break grid grid-cols-1 gap-3 p-4 md:grid-cols-2"
                    >
                      <div className="flex gap-2.5 text-sm text-zinc-800">
                        <span className="mt-0.5 font-mono text-xs font-medium text-zinc-400 tabular-nums">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{kp.id}</span>
                      </div>
                      <div
                        className="font-zh text-sm leading-relaxed text-zinc-900 md:border-l md:border-zinc-200/80 md:pl-4"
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
            <section className="space-y-3.5">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                3. Keputusan Rapat{" "}
                <span className="font-zh font-normal text-zinc-400">
                  / 會議決議
                </span>
              </h3>
              {minutes.decisions.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada keputusan khusus tercatat.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 bg-zinc-50/40">
                  {minutes.decisions.map((dec, i) => (
                    <div
                      key={i}
                      className="print-avoid-break grid grid-cols-1 gap-3 p-4 md:grid-cols-2"
                    >
                      <div className="flex gap-2.5 text-sm text-zinc-800">
                        <span className="mt-0.5 font-mono text-xs font-medium text-zinc-400 tabular-nums">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{dec.id}</span>
                      </div>
                      <div
                        className="font-zh text-sm leading-relaxed text-zinc-900 md:border-l md:border-zinc-200/80 md:pl-4"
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
            <section className="space-y-3.5">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900">
                4. Daftar Tindak Lanjut{" "}
                <span className="font-zh font-normal text-zinc-400">
                  / 待辦事項 (Action Items)
                </span>
              </h3>
              {minutes.actionItems.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada daftar tindak lanjut tercatat.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-zinc-200/80">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200/80 bg-zinc-50/80 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                        <th className="px-3.5 py-2.5">#</th>
                        <th className="px-3.5 py-2.5">
                          Tugas (Bahasa Indonesia)
                        </th>
                        <th className="font-zh px-3.5 py-2.5">
                          任務內容 (繁體中文)
                        </th>
                        <th className="px-3.5 py-2.5">PIC</th>
                        <th className="px-3.5 py-2.5">Tenggat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {minutes.actionItems.map((item, i) => (
                        <tr key={i} className="align-top">
                          <td className="px-3.5 py-3 font-mono text-xs text-zinc-400 tabular-nums">
                            {i + 1}
                          </td>
                          <td className="px-3.5 py-3 leading-relaxed text-zinc-800">
                            {item.taskId}
                          </td>
                          <td
                            className="font-zh px-3.5 py-3 leading-relaxed text-zinc-900"
                            lang="zh-Hant"
                          >
                            {item.taskZhTw}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 font-medium text-zinc-700">
                            {item.pic || "-"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-zinc-500 tabular-nums">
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
        <section className="space-y-3.5 border-t border-zinc-200/80 pt-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold tracking-tight text-zinc-900 tabular-nums">
              Lampiran: Transkrip Lengkap ({segments.length} segmen){" "}
              <span className="font-zh font-normal text-zinc-400">
                / 完整逐字稿
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setTranscriptOpen((v) => !v)}
              className="no-print inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
            >
              {transcriptOpen ? (
                <>
                  Sembunyikan
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Tampilkan Transkrip
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>

          <div
            className={`${
              transcriptOpen ? "block" : "hidden print:block"
            } divide-y divide-zinc-100 rounded-xl border border-zinc-200/80`}
          >
            {segments.length === 0 ? (
              <p className="p-4 text-sm italic text-zinc-400">
                Belum ada segmen transkrip.
              </p>
            ) : (
              segments.map((seg) => (
                <div
                  key={seg.id}
                  className="print-avoid-break grid grid-cols-1 gap-3 p-3.5 text-xs sm:text-sm md:grid-cols-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400 tabular-nums">
                      <span>
                        #{seg.seq} · {formatTime(seg.createdAt)}
                      </span>
                      {seg.speakerLabel && (
                        <span className="font-sans rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200/80">
                          {seg.speakerLabel}
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed text-zinc-800">
                      {seg.textId}
                    </p>
                  </div>
                  <div
                    className="space-y-1 md:border-l md:border-zinc-200/80 md:pl-4"
                    lang="zh-Hant"
                  >
                    <p className="font-zh font-medium leading-relaxed text-zinc-900">
                      {seg.textZhTw}
                    </p>
                    {seg.pinyin && (
                      <p className="text-xs text-zinc-500">{seg.pinyin}</p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </article>
    </main>
  );
}
