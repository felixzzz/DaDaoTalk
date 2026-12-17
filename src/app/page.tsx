"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Cpu,
  FileText,
  Hash,
  Loader2,
  MessageSquareText,
  Mic,
  Monitor,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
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

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<SessionMode>("mimbar");
  const [title, setTitle] = useState("");
  const [direction, setDirection] = useState<TranslationDirection>("auto");
  const [contextNotes, setContextNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const activeProviderLabel =
    settings?.aiProvider === "openrouter"
      ? "OpenRouter"
      : settings?.aiProvider === "nvidia"
        ? "NVIDIA NIM"
        : "Google Gemini API (Direct)";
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
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      {/* Header & AI Status Bar */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-zh text-xs font-semibold uppercase tracking-widest text-amber-700">
            Studio Terjemahan Kontekstual · 即時口譯工作室
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
            Dashboard Sesi
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Transkrip dan terjemahan dua arah{" "}
            <span className="font-medium text-stone-800">
              Bahasa Indonesia ↔ <span className="font-zh">繁體中文</span>
            </span>{" "}
            untuk mimbar ceramah, diskusi Dharma, dan rapat daring.
          </p>
        </div>

        {/* Active AI Provider Status Pill */}
        {settings && (
          <Link
            href="/settings"
            className="inline-flex items-center gap-3 self-start rounded-xl border border-stone-200 bg-white px-4 py-2.5 shadow-xs transition-colors hover:border-amber-300 hover:bg-amber-50/40 sm:self-auto"
          >
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                isKeyConfigured
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              <Cpu className="h-4 w-4" />
            </span>
            <div className="text-left">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                <span>{activeProviderLabel}</span>
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isKeyConfigured ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                />
              </div>
              <div className="font-mono text-[11px] text-stone-500">
                {activeModel || "Model belum diatur"}
              </div>
            </div>
          </Link>
        )}
      </div>

      {/* Warning banner when API key is missing */}
      {settings && !isKeyConfigured && (
        <div className="mb-8 flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 text-amber-950 shadow-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-sm font-semibold">
                API Key AI ({activeProviderLabel}) belum dikonfigurasi
              </h2>
              <p className="mt-0.5 text-xs text-amber-900/80">
                Masukkan API Key Google Gemini atau OpenRouter di halaman
                Pengaturan agar transkrip, terjemahan real-time, dan notulensi
                AI dapat berjalan.
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800"
          >
            <Settings className="h-3.5 w-3.5" />
            Atur API Key
          </Link>
        </div>
      )}

      {/* Quick-Start Cards */}
      <section aria-label="Mulai sesi baru" className="mb-10">
        <div className="grid gap-5 md:grid-cols-2">
          {/* Card 1: Mimbar / Ceramah */}
          <button
            type="button"
            onClick={() => openCreateModal("mimbar")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-amber-200/90 bg-gradient-to-br from-white via-amber-50/30 to-amber-50/70 p-6 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-600 text-white shadow-sm shadow-amber-700/20">
                  <Mic className="h-6 w-6" />
                </span>
                <span className="font-zh rounded-full bg-amber-100/90 px-3 py-1 text-xs font-semibold text-amber-900">
                  講台 / 講座模式
                </span>
              </div>
              <h2 className="mt-5 text-lg font-bold text-stone-900">
                Mulai Sesi Mimbar / Ceramah
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                Cocok untuk ceramah Dharma, kelas Yi Guan Dao, atau seminar aula.
                Mendukung Mic / Mixer USB, Layar Proyektor layar penuh, serta QR
                Code bagi peserta di ponsel.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-amber-800">
              <span>Buat Sesi Mimbar</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>

          {/* Card 2: Meeting Online */}
          <button
            type="button"
            onClick={() => openCreateModal("meeting")}
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-stone-200 bg-gradient-to-br from-white via-slate-50/40 to-stone-100/60 p-6 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-stone-400 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-stone-800 text-white shadow-sm">
                  <Video className="h-6 w-6" />
                </span>
                <span className="font-zh rounded-full bg-stone-200/80 px-3 py-1 text-xs font-semibold text-stone-800">
                  線上會議模式
                </span>
              </div>
              <h2 className="mt-5 text-lg font-bold text-stone-900">
                Mulai Sesi Meeting Online
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
                Dirancang untuk rapat Zoom, Google Meet, atau Teams. Menangkap
                suara mikrofon Anda sekaligus audio tab peserta lain, lalu
                menghasilkan notulensi dwibahasa otomatis.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-stone-800">
              <span>Buat Sesi Meeting</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </div>
          </button>
        </div>
      </section>

      {/* Riwayat Sesi */}
      <section aria-label="Riwayat sesi">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              Riwayat Sesi{" "}
              <span className="font-zh text-sm font-normal text-stone-500">
                會議與講座紀錄
              </span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Muat Ulang
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-stone-200 bg-white py-16 text-stone-500">
            <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-amber-600" />
            <span className="text-sm">Memuat riwayat sesi...</span>
          </div>
        ) : sessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 px-6 py-14 text-center">
            <Sparkles className="mx-auto h-9 w-9 text-amber-600/70" />
            <h3 className="mt-3 text-base font-semibold text-stone-800">
              Belum ada sesi tersimpan
            </h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-stone-500">
              Mulai sesi Mimbar / Ceramah atau Meeting Online di atas untuk
              merekam transkrip dan terjemahan kontekstual secara langsung.
            </p>
            <button
              type="button"
              onClick={() => openCreateModal("mimbar")}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-800"
            >
              <Plus className="h-4 w-4" />
              Mulai Sesi Pertama
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <article
                key={session.id}
                className="flex flex-col gap-4 rounded-2xl border border-stone-200/90 bg-white p-5 shadow-xs transition-colors hover:border-stone-300 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={session.status} />
                    <ModeBadge mode={session.mode} />
                    <span className="inline-flex items-center gap-1 rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-semibold text-stone-700">
                      <Hash className="h-3 w-3 text-stone-400" />
                      {session.roomCode}
                    </span>
                    {session.hasMinutes && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200/80">
                        <FileText className="h-3 w-3" />
                        Notulensi Tersedia
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 truncate text-base font-bold text-stone-900">
                    <Link
                      href={`/session/${session.id}`}
                      className="hover:text-amber-800"
                    >
                      {session.title}
                    </Link>
                  </h3>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquareText className="h-3.5 w-3.5 text-stone-400" />
                      {session.segmentCount ?? 0} segmen
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-stone-400" />
                      {formatDateId(session.createdAt)}
                    </span>
                    <span className="text-stone-400">
                      {DIRECTION_LABELS[session.direction] ?? session.direction}
                    </span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 lg:border-t-0 lg:pt-0">
                  <Link
                    href={`/session/${session.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800"
                  >
                    Buka Studio
                  </Link>
                  <Link
                    href={`/projector/${session.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50"
                  >
                    <Monitor className="h-3.5 w-3.5 text-stone-500" />
                    Layar Proyektor
                  </Link>
                  <Link
                    href={`/session/${session.id}/minutes`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-stone-500" />
                    Notulensi
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession(session)}
                    disabled={deletingId === session.id}
                    title="Hapus sesi"
                    className="inline-flex items-center justify-center rounded-lg border border-stone-200 bg-white p-2 text-stone-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-session-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <ModeBadge mode={selectedMode} />
                <h2
                  id="create-session-title"
                  className="mt-2 text-lg font-bold text-stone-900"
                >
                  {selectedMode === "mimbar"
                    ? "Mulai Sesi Mimbar / Ceramah"
                    : "Mulai Sesi Meeting Online"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSession} className="mt-5 space-y-4">
              {/* Mode switcher inside modal */}
              <div>
                <label className="block text-xs font-semibold text-stone-700">
                  Mode Sesi
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMode("mimbar")}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      selectedMode === "mimbar"
                        ? "border-amber-600 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    <Mic className="h-3.5 w-3.5" />
                    Mimbar / Ceramah
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMode("meeting")}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                      selectedMode === "meeting"
                        ? "border-stone-800 bg-stone-100 text-stone-900"
                        : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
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
                  className="block text-xs font-semibold text-stone-700"
                >
                  Judul Sesi <span className="text-red-500">*</span>
                </label>
                <input
                  id="session-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    selectedMode === "mimbar"
                      ? "Contoh: Kelas Dharma Mingguan — Bab Kasih Sayang"
                      : "Contoh: Rapat Mingguan Proyek Pembangunan Vihara"
                  }
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {/* Direction */}
              <div>
                <label
                  htmlFor="session-direction"
                  className="block text-xs font-semibold text-stone-700"
                >
                  Arah Bahasa Default
                </label>
                <select
                  id="session-direction"
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as TranslationDirection)
                  }
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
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
                  className="block text-xs font-semibold text-stone-700"
                >
                  Catatan Konteks{" "}
                  <span className="font-normal text-stone-400">(opsional)</span>
                </label>
                <textarea
                  id="session-context"
                  rows={3}
                  value={contextNotes}
                  onChange={(e) => setContextNotes(e.target.value)}
                  placeholder="Nama pembicara, tema kitab/sutra, istilah khusus proyek, atau lokasi agar terjemahan AI semakin akurat..."
                  className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-600 hover:bg-stone-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-800 disabled:opacity-60"
                >
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  Masuk Studio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
