"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Clock,
  Disc3,
  Download,
  HardDrive,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { RecordingManifest } from "@/lib/recordings/store";

export interface RecordingsPanelProps {
  sessionId: string;
}

function formatDurationHms(durationMs: number): string {
  const totalSec = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return [hours, minutes, seconds]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function formatSizeMb(sizeBytes: number): string {
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRecordingDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RecordingsPanel({ sessionId }: RecordingsPanelProps) {
  const [recordings, setRecordings] = useState<RecordingManifest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchRecordings = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = await fetch(`/api/sessions/${sessionId}/recordings`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(data?.error || "Gagal memuat daftar rekaman.");
        }
        const data = (await res.json()) as {
          recordings?: RecordingManifest[];
        };
        setRecordings(Array.isArray(data.recordings) ? data.recordings : []);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat daftar rekaman."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [sessionId]
  );

  useEffect(() => {
    void fetchRecordings(false);
  }, [fetchRecordings]);

  const handleDelete = async (rec: RecordingManifest) => {
    if (deletingId) return;
    const confirmed = window.confirm(
      `Hapus rekaman audio (${formatRecordingDate(rec.createdAt)})? File rekaman akan dihapus permanen.`
    );
    if (!confirmed) return;

    setDeletingId(rec.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/${sessionId}/recordings/${rec.id}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(data?.error || "Gagal menghapus rekaman.");
      }
      setRecordings((prev) => prev.filter((item) => item.id !== rec.id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus rekaman."
      );
    } finally {
      setDeletingId(null);
    }
  };

  if (!loading && recordings.length === 0 && !error) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Disc3 className="h-4 w-4 text-[#c96a22] dark:text-[#e08238]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
            Rekaman Audio ({recordings.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => void fetchRecordings(true)}
          disabled={loading || refreshing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
        >
          <RefreshCw
            className={`h-3 w-3 ${refreshing ? "animate-spin text-[#c96a22]" : ""}`}
          />
          Muat Ulang
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && recordings.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-4 text-xs text-zinc-500 dark:text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
          <span>Memuat rekaman...</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {recordings.map((rec) => {
            const mediaUrl = `/api/sessions/${sessionId}/recordings/${rec.id}`;
            const downloadUrl = `${mediaUrl}?download=1`;
            const isComplete = rec.status === "complete";
            const isDeleting = deletingId === rec.id;

            return (
              <div
                key={rec.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {formatRecordingDate(rec.createdAt)}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isComplete
                            ? "border border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border border-[#c96a22]/30 bg-[#c96a22]/10 text-[#b35a17] dark:text-[#e08238]"
                        }`}
                      >
                        {isComplete ? "Selesai" : "Merekam"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1 font-mono-code tabular-nums">
                        <Clock className="h-3 w-3" />
                        {formatDurationHms(rec.durationMs)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-code tabular-nums">
                        <HardDrive className="h-3 w-3" />
                        {formatSizeMb(rec.sizeBytes)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <a
                      href={downloadUrl}
                      download={`dadaotalk-${sessionId}-${rec.id}.${rec.ext}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-[#c96a22]/30 hover:bg-[#c96a22]/10 hover:text-[#c96a22] dark:text-zinc-300 dark:hover:text-[#e08238]"
                    >
                      <Download className="h-3 w-3" />
                      Unduh
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDelete(rec)}
                      disabled={isDeleting}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-400 cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      Hapus
                    </button>
                  </div>
                </div>

                <audio
                  controls
                  preload="none"
                  src={mediaUrl}
                  className="h-9 w-full"
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
