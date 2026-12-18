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
  const [draftTitle, setDraftTitle] = useState("");
  const [draftSummaryId, setDraftSummaryId] = useState("");
  const [draftSummaryZhTw, setDraftSummaryZhTw] = useState("");
  const [draftKeyPoints, setDraftKeyPoints] = useState<BilingualItem[]>([]);
  const [draftDecisions, setDraftDecisions] = useState<BilingualItem[]>([]);
  const [draftActionItems, setDraftActionItems] = useState<ActionItem[]>([]);

  // Inline quick-edit title state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [quickTitleDraft, setQuickTitleDraft] = useState("");
  const [savingTitle, setSavingTitle] = useState(false);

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
    if (!minutes || !session) return;
    setIsEditingTitle(false);
    setDraftTitle(session.title ?? "");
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

  const startEditingTitle = () => {
    if (!session) return;
    setQuickTitleDraft(session.title);
    setGenError(null);
    setEditNotice(null);
    setIsEditingTitle(true);
  };

  const cancelEditingTitle = () => {
    setIsEditingTitle(false);
    setGenError(null);
  };

  const handleSaveTitle = async () => {
    if (!session) return;
    const trimmed = quickTitleDraft.trim();
    if (!trimmed) {
      setGenError("Judul notulensi tidak boleh kosong.");
      return;
    }
    if (trimmed === session.title) {
      setIsEditingTitle(false);
      return;
    }

    setSavingTitle(true);
    setGenError(null);
    setEditNotice(null);
    try {
      const res = await fetch(
        `/api/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: trimmed }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGenError(data.error || "Gagal menyimpan perubahan judul notulensi.");
        return;
      }
      if (data.session) {
        setSession(data.session);
      } else {
        setSession((prev) => (prev ? { ...prev, title: trimmed } : prev));
      }
      setIsEditingTitle(false);
      setEditNotice("Judul notulensi berhasil diperbarui.");
    } catch (err: unknown) {
      setGenError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan jaringan saat menyimpan judul."
      );
    } finally {
      setSavingTitle(false);
    }
  };

  const handleSaveEdit = async () => {
    const trimmedTitle = draftTitle.trim();
    if (!trimmedTitle) {
      setGenError("Judul notulensi tidak boleh kosong.");
      return;
    }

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
            title: trimmedTitle,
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
      if (data.session) {
        setSession(data.session);
      } else {
        setSession((prev) => (prev ? { ...prev, title: trimmedTitle } : prev));
      }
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
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#c96a22]" />
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Memuat Notulensi Sesi...
          </p>
        </div>
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="mx-auto max-w-xl space-y-4 px-4 py-16 text-center">
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
          Sesi Tidak Ditemukan
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{error}</p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Top Navigation & Primary Actions (hidden on print) */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href={`/session/${session.id}`}
            className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            title="Kembali ke Operator Studio"
            aria-label="Kembali ke Operator Studio"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Notulensi Dwibahasa{" "}
              <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                · 雙語會議記錄
              </span>
            </h1>
            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              {session.title} · {segments.length} segmen transkrip
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {minutes && !isEditing && (
            <button
              type="button"
              onClick={startEditing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#c96a22] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-60 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
            >
              {generating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun Notulensi AI...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-[#e08238] dark:text-[#c96a22]" />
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
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
            Ekspor &amp; Bagikan
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/sessions/${encodeURIComponent(session.id)}/export/docx`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-zinc-400" />
              Word (.docx)
            </a>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5 text-zinc-400" />
              Markdown (.md)
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-zinc-400" />
              Cetak / PDF
            </button>

            <button
              type="button"
              onClick={() => void handleCopyWhatsApp()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              {waCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                  Tersalin untuk WhatsApp!
                </>
              ) : (
                <>
                  <MessageCircle className="h-3.5 w-3.5" />
                  Salin WhatsApp
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Feedback banners */}
      {editNotice && (
        <div className="no-print flex items-center justify-between rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {editNotice}
          </span>
          <button
            type="button"
            onClick={() => setEditNotice(null)}
            className="rounded p-1 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {genError && (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{genError}</span>
        </div>
      )}

      {/* Editorial Document Surface (visible on screen & print) */}
      <article className="space-y-10 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-10 print:border-0 print:bg-white print:p-0 print:text-zinc-900">
        <header className="space-y-3 border-b border-[var(--border-subtle)] pb-6 print:border-zinc-200">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            <span className="font-zh">
              {session.mode === "mimbar"
                ? "Notulensi Mimbar / Ceramah · 講道記錄"
                : "Notulensi Rapat · 會議記錄"}
            </span>
            <span>·</span>
            <span className="font-mono-code text-zinc-500 dark:text-zinc-400">
              KODE: {session.roomCode}
            </span>
          </div>
          {isEditing ? (
            <div className="space-y-1.5">
              <label
                htmlFor="edit-minutes-title"
                className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                Judul Notulensi
              </label>
              <input
                id="edit-minutes-title"
                type="text"
                maxLength={200}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Masukkan judul notulensi..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-lg font-semibold tracking-tight text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-50 sm:text-xl"
              />
            </div>
          ) : isEditingTitle ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSaveTitle();
              }}
              className="no-print flex flex-col gap-2 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                autoFocus
                maxLength={200}
                value={quickTitleDraft}
                onChange={(e) => setQuickTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") cancelEditingTitle();
                }}
                aria-label="Judul notulensi"
                placeholder="Masukkan judul notulensi..."
                className="flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-lg font-semibold tracking-tight text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-50 sm:text-xl"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  disabled={savingTitle}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c96a22] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-60 cursor-pointer"
                >
                  {savingTitle ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={cancelEditingTitle}
                  disabled={savingTitle}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Batal
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl print:text-zinc-900">
                {session.title}
              </h2>
              <button
                type="button"
                onClick={startEditingTitle}
                title="Ubah judul notulensi"
                aria-label="Ubah judul notulensi"
                className="no-print mt-1 inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-[#c96a22]/30 hover:bg-[#c96a22]/10 hover:text-[#c96a22] dark:text-zinc-400 dark:hover:text-[#e08238] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Ubah Judul</span>
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span>Tanggal: {formatDateTime(session.createdAt)}</span>
            {minutes?.updatedAt && (
              <span>Diperbarui: {formatDateTime(minutes.updatedAt)}</span>
            )}
          </div>
          {session.contextNotes && (
            <p className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 print:bg-zinc-50 print:text-zinc-700">
              <strong className="font-medium text-zinc-800 dark:text-zinc-200">
                Konteks:
              </strong>{" "}
              {session.contextNotes}
            </p>
          )}
        </header>

        {!minutes ? (
          <div className="space-y-4 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-400">
              <FileText className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Notulensi Dwibahasa Belum Dibuat
              </p>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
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
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                1. Ringkasan Eksekutif{" "}
                <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                  / 摘要總結
                </span>
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-summary-id"
                    className="block text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                  >
                    Bahasa Indonesia
                  </label>
                  <textarea
                    id="edit-summary-id"
                    rows={5}
                    value={draftSummaryId}
                    onChange={(e) => setDraftSummaryId(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-summary-zh"
                    className="font-zh block text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                  >
                    繁體中文
                  </label>
                  <textarea
                    id="edit-summary-zh"
                    rows={5}
                    lang="zh-Hant"
                    value={draftSummaryZhTw}
                    onChange={(e) => setDraftSummaryZhTw(e.target.value)}
                    className="font-zh mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  />
                </div>
              </div>
            </section>

            {/* 2. Edit Poin Pembahasan Utama */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  2. Poin Pembahasan Utama{" "}
                  <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                    / 重點討論事項
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftKeyPoints((prev) => [...prev, { id: "", zhTw: "" }])
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-300 cursor-pointer"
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
                      className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 md:grid-cols-[1fr_1fr_auto]"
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
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="font-zh w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="self-start rounded-lg p-2 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  3. Keputusan Rapat{" "}
                  <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                    / 會議決議
                  </span>
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setDraftDecisions((prev) => [...prev, { id: "", zhTw: "" }])
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-300 cursor-pointer"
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
                      className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 md:grid-cols-[1fr_1fr_auto]"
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
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="font-zh w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="self-start rounded-lg p-2 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  4. Daftar Tindak Lanjut{" "}
                  <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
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
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-300 cursor-pointer"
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
                      className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 md:grid-cols-[1.2fr_1.2fr_0.7fr_0.7fr_auto]"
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
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="font-zh w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
                        className="self-center rounded-lg p-2 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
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
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 print:text-zinc-900">
                1. Ringkasan Eksekutif{" "}
                <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                  / 摘要總結
                </span>
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-5 print:border-zinc-200 print:bg-zinc-50">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Bahasa Indonesia
                  </p>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200 print:text-zinc-800">
                    {minutes.summaryId || "-"}
                  </p>
                </div>
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-5 print:border-zinc-200 print:bg-zinc-50">
                  <p className="font-zh text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    繁體中文
                  </p>
                  <p
                    className="font-zh whitespace-pre-line text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 print:text-zinc-900"
                    lang="zh-Hant"
                  >
                    {minutes.summaryZhTw || "-"}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Poin Pembahasan Utama */}
            <section className="space-y-3.5">
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 print:text-zinc-900">
                2. Poin Pembahasan Utama{" "}
                <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                  / 重點討論事項
                </span>
              </h3>
              {minutes.keyPoints.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada poin pembahasan tercatat.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] print:divide-zinc-200 print:border-zinc-200">
                  {minutes.keyPoints.map((kp, i) => (
                    <div
                      key={i}
                      className="print-avoid-break grid grid-cols-1 gap-3 p-4 md:grid-cols-2"
                    >
                      <div className="flex gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 print:text-zinc-800">
                        <span className="font-mono-code mt-0.5 text-xs font-medium text-zinc-400 tabular-nums">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{kp.id}</span>
                      </div>
                      <div
                        className="font-zh text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 md:border-l md:border-[var(--border-subtle)] md:pl-4 print:border-zinc-200 print:text-zinc-900"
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
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 print:text-zinc-900">
                3. Keputusan Rapat{" "}
                <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                  / 會議決議
                </span>
              </h3>
              {minutes.decisions.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada keputusan khusus tercatat.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 print:divide-zinc-200 print:border-zinc-200 print:bg-white">
                  {minutes.decisions.map((dec, i) => (
                    <div
                      key={i}
                      className="print-avoid-break grid grid-cols-1 gap-3 p-4 md:grid-cols-2"
                    >
                      <div className="flex gap-2.5 text-sm text-zinc-800 dark:text-zinc-200 print:text-zinc-800">
                        <span className="font-mono-code mt-0.5 text-xs font-medium text-zinc-400 tabular-nums">
                          {i + 1}.
                        </span>
                        <span className="leading-relaxed">{dec.id}</span>
                      </div>
                      <div
                        className="font-zh text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 md:border-l md:border-[var(--border-subtle)] md:pl-4 print:border-zinc-200 print:text-zinc-900"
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
              <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 print:text-zinc-900">
                4. Daftar Tindak Lanjut{" "}
                <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                  / 待辦事項 (Action Items)
                </span>
              </h3>
              {minutes.actionItems.length === 0 ? (
                <p className="text-sm italic text-zinc-400">
                  Tidak ada daftar tindak lanjut tercatat.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] print:border-zinc-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 print:bg-zinc-50 print:text-zinc-700">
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
                    <tbody className="divide-y divide-[var(--border-subtle)] print:divide-zinc-200">
                      {minutes.actionItems.map((item, i) => (
                        <tr key={i} className="align-top">
                          <td className="font-mono-code px-3.5 py-3 text-xs text-zinc-400 tabular-nums">
                            {i + 1}
                          </td>
                          <td className="px-3.5 py-3 leading-relaxed text-zinc-800 dark:text-zinc-200 print:text-zinc-800">
                            {item.taskId}
                          </td>
                          <td
                            className="font-zh px-3.5 py-3 leading-relaxed text-zinc-900 dark:text-zinc-100 print:text-zinc-900"
                            lang="zh-Hant"
                          >
                            {item.taskZhTw}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 font-medium text-zinc-700 dark:text-zinc-300 print:text-zinc-700">
                            {item.pic || "-"}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-zinc-500 dark:text-zinc-400 tabular-nums">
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
        <section className="space-y-3.5 border-t border-[var(--border-subtle)] pt-6 print:border-zinc-200">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums print:text-zinc-900">
              Lampiran: Transkrip Lengkap ({segments.length} segmen){" "}
              <span className="font-zh font-normal text-zinc-400 dark:text-zinc-500">
                / 完整逐字稿
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setTranscriptOpen((v) => !v)}
              className="no-print inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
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
            } divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] print:divide-zinc-200 print:border-zinc-200`}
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
                    <div className="font-mono-code flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
                      <span>
                        #{seg.seq} · {formatTime(seg.createdAt)}
                      </span>
                      {seg.speakerLabel && (
                        <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-sans text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                          {seg.speakerLabel}
                        </span>
                      )}
                    </div>
                    <p className="leading-relaxed text-zinc-800 dark:text-zinc-200 print:text-zinc-800">
                      {seg.textId}
                    </p>
                  </div>
                  <div
                    className="space-y-1 md:border-l md:border-[var(--border-subtle)] md:pl-4 print:border-zinc-200"
                    lang="zh-Hant"
                  >
                    <p className="font-zh font-medium leading-relaxed text-zinc-900 dark:text-zinc-100 print:text-zinc-900">
                      {seg.textZhTw}
                    </p>
                    {seg.pinyin && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {seg.pinyin}
                      </p>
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
