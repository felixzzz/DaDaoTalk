"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Cpu,
  FileText,
  Film,
  Hash,
  Loader2,
  MessageSquareText,
  Mic,
  Monitor,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Tablet,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type {
  SessionMode,
  SessionStatus,
  TranslationDirection,
} from "@/db/schema";
import {
  DIRECTION_LABELS,
  ModeBadge,
  StatusBadge,
} from "@/components/StatusBadge";

interface SessionListItem {
  id: string;
  roomCode: string;
  title: string;
  mode: SessionMode;
  direction: TranslationDirection;
  status: SessionStatus;
  contextNotes: string;
  createdAt: string;
  endedAt: string | null;
  segmentCount?: number;
  hasMinutes?: boolean;
}

interface SettingsStatus {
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

type StatusFilter = "all" | SessionStatus;

function formatDateId(dateStr: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export default function DashboardPage() {
  const router = useRouter();

  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [settings, setSettings] = useState<SettingsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Archive filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<SessionMode>("mimbar");
  const [title, setTitle] = useState("");
  const [direction, setDirection] = useState<TranslationDirection>("auto");
  const [contextNotes, setContextNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Edit session modal state
  const [editingSession, setEditingSession] = useState<SessionListItem | null>(
    null
  );
  const [editTitle, setEditTitle] = useState("");
  const [editMode, setEditMode] = useState<SessionMode>("mimbar");
  const [editDirection, setEditDirection] =
    useState<TranslationDirection>("auto");
  const [editStatus, setEditStatus] = useState<SessionStatus>("live");
  const [editContextNotes, setEditContextNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFormError, setEditFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sessRes, setRes] = await Promise.all([
        fetch("/api/sessions", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);

      if (sessRes.ok) {
        const sessData = await sessRes.json();
        const list = Array.isArray(sessData)
          ? sessData
          : Array.isArray(sessData?.sessions)
            ? sessData.sessions
            : [];
        setSessions(list);
      } else {
        setError("Gagal memuat daftar riwayat sesi.");
      }

      if (setRes.ok) {
        const setData = await setRes.json();
        setSettings(setData);
      }
    } catch {
      setError("Tidak dapat terhubung ke server. Periksa koneksi Anda.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!modalOpen && !editingSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalOpen(false);
        setEditingSession(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, editingSession]);

  const openEditModal = (session: SessionListItem) => {
    setEditingSession(session);
    setEditTitle(session.title);
    setEditMode(session.mode);
    setEditDirection(session.direction);
    setEditStatus(session.status);
    setEditContextNotes(session.contextNotes ?? "");
    setEditFormError(null);
  };

  const handleUpdateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSession) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setEditFormError("Judul sesi wajib diisi.");
      return;
    }

    setSavingEdit(true);
    setEditFormError(null);
    try {
      const res = await fetch(`/api/sessions/${editingSession.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          mode: editMode,
          direction: editDirection,
          status: editStatus,
          contextNotes: editContextNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditFormError(data?.error || "Gagal menyimpan perubahan sesi.");
        return;
      }
      const updated = data?.session;
      if (updated) {
        setSessions((prev) =>
          prev.map((item) =>
            item.id === editingSession.id
              ? {
                  ...item,
                  title: updated.title,
                  mode: updated.mode,
                  direction: updated.direction,
                  status: updated.status,
                  contextNotes: updated.contextNotes,
                  endedAt: updated.endedAt,
                }
              : item
          )
        );
      }
      setEditingSession(null);
    } catch {
      setEditFormError("Terjadi kesalahan jaringan saat menyimpan sesi.");
    } finally {
      setSavingEdit(false);
    }
  };

  const openCreateModal = (mode: SessionMode) => {
    setSelectedMode(mode);
    setTitle("");
    setDirection("auto");
    setContextNotes("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError("Judul sesi wajib diisi.");
      return;
    }

    setCreating(true);
    setFormError(null);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          mode: selectedMode,
          direction,
          contextNotes: contextNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data?.error || "Gagal membuat sesi baru.");
        return;
      }
      const createdId = data?.id ?? data?.session?.id;
      if (createdId) {
        setModalOpen(false);
        router.push(`/session/${createdId}`);
      } else {
        setFormError("Respon server tidak memuat ID sesi.");
      }
    } catch {
      setFormError("Terjadi kesalahan jaringan saat membuat sesi.");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteSession = async (session: SessionListItem) => {
    const confirmed = window.confirm(
      `Hapus sesi "${session.title}" beserta seluruh transkrip dan notulensinya? Tindakan ini tidak dapat dibatalkan.`
    );
    if (!confirmed) return;

    setDeletingId(session.id);
    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((item) => item.id !== session.id));
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data?.error || "Gagal menghapus sesi.");
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat menghapus sesi.");
    } finally {
      setDeletingId(null);
    }
  };

  const stats = useMemo(() => {
    const liveCount = sessions.filter((s) => s.status === "live").length;
    const totalSegments = sessions.reduce(
      (sum, s) => sum + (s.segmentCount ?? 0),
      0
    );
    return {
      totalSessions: sessions.length,
      liveCount,
      totalSegments,
    };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.roomCode.toLowerCase().includes(q)
      );
    });
  }, [sessions, searchQuery, statusFilter]);

  const activeProviderLabel =
    settings?.aiProvider === "openrouter"
      ? "OpenRouter"
      : settings?.aiProvider === "nvidia"
        ? "NVIDIA NIM"
        : "Google Gemini API";
  const activeModel =
    settings?.aiProvider === "openrouter"
      ? settings.openrouterModel
      : settings?.aiProvider === "nvidia"
        ? settings.nvidiaModel
        : settings?.geminiModel;
  const isKeyConfigured = settings
    ? settings.aiProvider === "openrouter"
      ? settings.hasOpenrouterKey
      : settings.aiProvider === "nvidia"
        ? settings.hasNvidiaKey
        : settings.hasGeminiKey
    : true;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Editorial Studio Header */}
      <header className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-zh text-xs font-medium tracking-wide text-zinc-400 dark:text-zinc-500">
            Studio Terjemahan Kontekstual · 即時口譯工作室
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            Dashboard Sesi
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Transkrip dan terjemahan dua arah{" "}
            <span className="font-medium text-zinc-900 dark:text-zinc-200">
              Bahasa Indonesia ↔ <span className="font-zh">繁體中文</span>
            </span>{" "}
            untuk mimbar ceramah, diskusi Dharma, dan rapat daring.
          </p>
        </div>

        {/* Active AI Engine Status Pill */}
        {settings && (
          <Link
            href="/settings"
            className="group inline-flex items-center gap-3 self-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 transition-colors hover:border-[var(--border-strong)] sm:self-auto cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300">
              <Cpu className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                <span>{activeProviderLabel}</span>
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    isKeyConfigured ? "bg-emerald-500" : "bg-[#c96a22]"
                  }`}
                />
              </div>
              <div className="font-mono-code max-w-[200px] truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                {activeModel || "Model belum diatur"}
              </div>
            </div>
          </Link>
        )}
      </header>

      {/* Warning banner when API key is missing */}
      {settings && !isKeyConfigured && (
        <div className="mb-8 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-zinc-900 dark:text-zinc-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
            <div>
              <h2 className="text-sm font-semibold">
                API Key AI ({activeProviderLabel}) belum dikonfigurasi
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Masukkan API Key Google Gemini, OpenRouter, atau NVIDIA NIM di
                halaman Pengaturan agar transkrip, terjemahan real-time, dan
                notulensi AI dapat berjalan.
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            Atur API Key
          </Link>
        </div>
      )}

      {/* Bento Quick-Start Launcher + Metrics */}
      <section aria-label="Mulai sesi baru" className="mb-10 space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          {/* Launcher 1: Mimbar / Ceramah */}
          <button
            type="button"
            onClick={() => openCreateModal("mimbar")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-left transition-colors duration-200 hover:border-[var(--border-strong)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40"
          >
            <div
              aria-hidden="true"
              className="bg-dot-grid pointer-events-none absolute top-0 right-0 h-32 w-44 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]"
            />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-zinc-800 transition-colors duration-200 group-hover:border-[#c96a22]/30 group-hover:bg-[#c96a22] group-hover:text-white dark:text-zinc-200">
                  <Mic className="h-5 w-5" />
                </span>
                <span className="font-zh rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  講台 / 講座模式
                </span>
              </div>
              <h2 className="mt-5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Mulai Sesi Mimbar / Ceramah
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Untuk ceramah Dharma, kelas Yi Guan Dao, atau seminar aula
                dengan Mic / Mixer USB, Layar Proyektor, dan QR Peserta.
              </p>
            </div>

            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Mic / Mixer
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Proyektor
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  QR Ponsel
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#c96a22] dark:text-[#e08238]">
                <span>Buat Sesi</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </div>
          </button>

          {/* Launcher 2: Meeting Online */}
          <button
            type="button"
            onClick={() => openCreateModal("meeting")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-left transition-colors duration-200 hover:border-[var(--border-strong)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40"
          >
            <div
              aria-hidden="true"
              className="bg-dot-grid pointer-events-none absolute top-0 right-0 h-32 w-44 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]"
            />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-zinc-800 transition-colors duration-200 group-hover:border-zinc-900 group-hover:bg-zinc-900 group-hover:text-white dark:text-zinc-200 dark:group-hover:border-zinc-100 dark:group-hover:bg-zinc-100 dark:group-hover:text-zinc-950">
                  <Video className="h-5 w-5" />
                </span>
                <span className="font-zh rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  線上會議模式
                </span>
              </div>
              <h2 className="mt-5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Mulai Sesi Meeting Online
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Untuk rapat Zoom, Google Meet, atau Teams. Menangkap mikrofon
                dan audio tab sekaligus lalu menyusun notulensi dwibahasa.
              </p>
            </div>

            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Audio Tab + Mic
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Notulensi AI
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-[#c96a22] dark:group-hover:text-[#e08238]">
                <span>Buat Sesi</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </div>
          </button>

          {/* Launcher 3: Transkrip Video & Link */}
          <Link
            href="/video"
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-left transition-colors duration-200 hover:border-[var(--border-strong)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40"
          >
            <div
              aria-hidden="true"
              className="bg-dot-grid pointer-events-none absolute top-0 right-0 h-32 w-44 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]"
            />
            <div className="relative">
              <div className="flex items-center justify-between gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-zinc-800 transition-colors duration-200 group-hover:border-[#c96a22]/30 group-hover:bg-[#c96a22] group-hover:text-white dark:text-zinc-200">
                  <Film className="h-5 w-5" />
                </span>
                <span className="font-zh rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  影片 / 連結轉錄
                </span>
              </div>
              <h2 className="mt-5 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Transkrip Video & Link
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Unggah file video atau tempel link YouTube / Google Drive untuk
                transkripsi dwibahasa dan ringkasan AI otomatis.
              </p>
            </div>

            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Upload Video
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  YouTube
                </span>
                <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5">
                  Google Drive
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#c96a22] dark:text-[#e08238]">
                <span>Mulai</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        </div>

        {/* Compact Bento Metrics Strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Total Sesi
            </p>
            <p className="mt-1 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
              {stats.totalSessions}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Sedang Live
            </p>
            <div className="mt-1 flex items-center gap-2">
              <p className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
                {stats.liveCount}
              </p>
              {stats.liveCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <Radio className="h-2.5 w-2.5" />
                  Aktif
                </span>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Total Segmen
            </p>
            <p className="mt-1 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
              {stats.totalSegments}
            </p>
          </div>
        </div>
      </section>

      {/* Riwayat Sesi */}
      <section aria-label="Riwayat sesi">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Riwayat Sesi
            </h2>
            <span className="font-zh text-xs text-zinc-400 dark:text-zinc-500">
              會議與講座紀錄
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search input */}
            <div className="relative flex-1 sm:w-56 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari judul atau kode..."
                aria-label="Cari sesi"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
              />
            </div>

            {/* Segmented status filter */}
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
              {(
                [
                  { key: "all", label: "Semua" },
                  { key: "live", label: "Live" },
                  { key: "ended", label: "Selesai" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    statusFilter === tab.key
                      ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
              >
                <div className="flex items-center gap-2">
                  <div className="h-5 w-14 rounded-full bg-[var(--bg-subtle)]" />
                  <div className="h-5 w-24 rounded-full bg-[var(--bg-subtle)]" />
                  <div className="h-5 w-16 rounded-md bg-[var(--bg-subtle)]" />
                </div>
                <div className="mt-3 h-5 w-2/5 rounded-md bg-[var(--bg-subtle)]" />
                <div className="mt-2.5 h-3.5 w-1/3 rounded-md bg-[var(--bg-subtle)]" />
              </div>
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-16 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-zinc-500 dark:text-zinc-400">
              <Sparkles className="h-5 w-5" />
            </span>
            <h3 className="mt-3.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Belum ada sesi tersimpan
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Mulai sesi Mimbar / Ceramah atau Meeting Online di atas untuk
              merekam transkrip dan terjemahan kontekstual secara langsung.
            </p>
            <button
              type="button"
              onClick={() => openCreateModal("mimbar")}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Mulai Sesi Pertama
            </button>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Tidak ada sesi yang cocok dengan filter.
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Ubah kata kunci pencarian atau pilih tab status lainnya.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {filteredSessions.map((session) => (
              <article
                key={session.id}
                className="flex flex-col gap-4 p-5 transition-colors hover:bg-[var(--bg-subtle)]/45 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={session.status} />
                    <ModeBadge mode={session.mode} />
                    <span className="font-mono-code inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      <Hash className="h-3 w-3 text-zinc-400" />
                      {session.roomCode}
                    </span>
                    {session.hasMinutes && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                        <FileText className="h-3 w-3 text-[#c96a22] dark:text-[#e08238]" />
                        Notulensi
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2.5 truncate text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
                    <Link
                      href={`/session/${session.id}`}
                      className="transition-colors hover:text-[#c96a22] dark:hover:text-[#e08238] cursor-pointer"
                    >
                      {session.title}
                    </Link>
                  </h3>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquareText className="h-3.5 w-3.5 text-zinc-400" />
                      {session.segmentCount ?? 0} segmen
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-zinc-400" />
                      {formatDateId(session.createdAt)}
                    </span>
                    <span className="text-zinc-400 dark:text-zinc-500">
                      {DIRECTION_LABELS[session.direction] ?? session.direction}
                    </span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3 lg:border-t-0 lg:pt-0">
                  <Link
                    href={`/session/${session.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
                  >
                    Buka Studio
                  </Link>
                  <Link
                    href={`/projector/${session.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <Monitor className="h-3.5 w-3.5 text-zinc-400" />
                    Proyektor
                  </Link>
                  <Link
                    href={`/companion/${session.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <Tablet className="h-3.5 w-3.5 text-zinc-400" />
                    Companion
                  </Link>
                  <Link
                    href={`/session/${session.id}/minutes`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5 text-zinc-400" />
                    Notulensi
                  </Link>
                  <button
                    type="button"
                    onClick={() => openEditModal(session)}
                    title="Ubah sesi"
                    aria-label={`Ubah sesi ${session.title}`}
                    className="inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-zinc-400 transition-colors hover:border-[#c96a22]/30 hover:bg-[#c96a22]/10 hover:text-[#c96a22] dark:hover:text-[#e08238] cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession(session)}
                    disabled={deletingId === session.id}
                    title="Hapus sesi"
                    aria-label={`Hapus sesi ${session.title}`}
                    className="inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-zinc-400 transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                  >
                    {deletingId === session.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Create Session Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-session-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <ModeBadge mode={selectedMode} />
                <h2
                  id="create-session-title"
                  className="mt-2.5 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
                >
                  {selectedMode === "mimbar"
                    ? "Mulai Sesi Mimbar / Ceramah"
                    : "Mulai Sesi Meeting Online"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSession} className="mt-5 space-y-4">
              {/* Mode switcher inside modal */}
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Mode Sesi
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                  <button
                    type="button"
                    onClick={() => setSelectedMode("mimbar")}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      selectedMode === "mimbar"
                        ? "bg-[#c96a22] text-white shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Mimbar / Ceramah
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMode("meeting")}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      selectedMode === "meeting"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Video className="h-3.5 w-3.5" />
                    Meeting Online
                  </button>
                </div>
              </div>

              {/* Title */}
              <div>
                <label
                  htmlFor="session-title"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Judul Sesi <span className="text-rose-500">*</span>
                </label>
                <input
                  id="session-title"
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    selectedMode === "mimbar"
                      ? "Contoh: Kelas Dharma Mingguan — Bab Kasih Sayang"
                      : "Contoh: Rapat Mingguan Proyek Pembangunan Vihara"
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                />
              </div>

              {/* Direction */}
              <div>
                <label
                  htmlFor="session-direction"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Arah Bahasa Default
                </label>
                <select
                  id="session-direction"
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as TranslationDirection)
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                >
                  <option value="auto">
                    Otomatis — Deteksi ID ↔ 繁體中文
                  </option>
                  <option value="id-to-zh">
                    Bahasa Indonesia → 繁體中文
                  </option>
                  <option value="zh-to-id">
                    繁體中文 → Bahasa Indonesia
                  </option>
                </select>
              </div>

              {/* Context Notes */}
              <div>
                <label
                  htmlFor="session-context"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Catatan Konteks{" "}
                  <span className="font-normal text-zinc-400">(opsional)</span>
                </label>
                <textarea
                  id="session-context"
                  rows={3}
                  value={contextNotes}
                  onChange={(e) => setContextNotes(e.target.value)}
                  placeholder="Nama pembicara, tema kitab/sutra, istilah khusus proyek, atau lokasi agar terjemahan AI semakin akurat..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#c96a22] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-60 cursor-pointer"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Masuk Studio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit Session Modal */}
      {editingSession && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 p-4 backdrop-blur-sm"
          onClick={() => !savingEdit && setEditingSession(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-session-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ModeBadge mode={editMode} />
                  <span className="font-mono-code inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                    <Hash className="h-3 w-3 text-zinc-400" />
                    {editingSession.roomCode}
                  </span>
                </div>
                <h2
                  id="edit-session-title"
                  className="mt-2.5 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
                >
                  Ubah Detail Sesi
                </h2>
              </div>
              <button
                type="button"
                onClick={() => !savingEdit && setEditingSession(null)}
                className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateSession} className="mt-5 space-y-4">
              {/* Mode switcher */}
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Mode Sesi
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                  <button
                    type="button"
                    onClick={() => setEditMode("mimbar")}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      editMode === "mimbar"
                        ? "bg-[#c96a22] text-white shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Mimbar / Ceramah
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditMode("meeting")}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      editMode === "meeting"
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Video className="h-3.5 w-3.5" />
                    Meeting Online
                  </button>
                </div>
              </div>

              {/* Title */}
              <div>
                <label
                  htmlFor="edit-session-title-input"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Judul Sesi <span className="text-rose-500">*</span>
                </label>
                <input
                  id="edit-session-title-input"
                  type="text"
                  required
                  autoFocus
                  maxLength={200}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Masukkan judul sesi..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                />
              </div>

              {/* Direction & Status */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-session-direction"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Arah Bahasa Default
                  </label>
                  <select
                    id="edit-session-direction"
                    value={editDirection}
                    onChange={(e) =>
                      setEditDirection(e.target.value as TranslationDirection)
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  >
                    <option value="auto">Otomatis (ID ↔ 繁體中文)</option>
                    <option value="id-to-zh">Indonesia → 繁體中文</option>
                    <option value="zh-to-id">繁體中文 → Indonesia</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-session-status"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Status Sesi
                  </label>
                  <select
                    id="edit-session-status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as SessionStatus)
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  >
                    <option value="live">Live (Aktif)</option>
                    <option value="ended">Selesai</option>
                  </select>
                </div>
              </div>

              {/* Context Notes */}
              <div>
                <label
                  htmlFor="edit-session-context"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Catatan Konteks{" "}
                  <span className="font-normal text-zinc-400">(opsional)</span>
                </label>
                <textarea
                  id="edit-session-context"
                  rows={3}
                  maxLength={4000}
                  value={editContextNotes}
                  onChange={(e) => setEditContextNotes(e.target.value)}
                  placeholder="Nama pembicara, tema kitab/sutra, istilah khusus proyek, atau lokasi..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                />
              </div>

              {editFormError && (
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {editFormError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSession(null)}
                  disabled={savingEdit}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#c96a22] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
