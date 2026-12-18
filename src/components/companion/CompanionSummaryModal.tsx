"use client";

import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquareText,
  Power,
  X,
} from "lucide-react";
import type { SessionStatus } from "@/db/schema";
import type { SessionRecorderSnapshot } from "@/lib/audio/session-recorder";
import { formatDuration } from "@/lib/companion/stopwatch";

export interface CompanionSummaryModalProps {
  open: boolean;
  sessionId: string;
  sessionStatus: SessionStatus;
  durationMs: number;
  newSegmentsCount: number;
  recordingEnabled: boolean;
  recorderState: SessionRecorderSnapshot | null;
  hasLocalBlob: boolean;
  endingSession: boolean;
  isDark: boolean;
  onDownloadRecording: () => void;
  onEndSession: () => void;
  onClose: () => void;
}

function describeServerSaveStatus(
  recordingEnabled: boolean,
  snapshot: SessionRecorderSnapshot | null
): string {
  if (!recordingEnabled || !snapshot) {
    return "Rekaman audio tidak diaktifkan pada sesi ini.";
  }
  switch (snapshot.uploadState) {
    case "synced":
      return "Rekaman tersimpan & tersinkron di server.";
    case "uploading":
      return `Masih mengunggah (${snapshot.pendingChunks} bagian tersisa).`;
    case "local-only":
      return "Tersimpan lokal di perangkat (tidak diunggah ke server).";
    case "error":
      return snapshot.error
        ? `Gagal sinkron ke server (${snapshot.error}). Gunakan Unduh Rekaman sebagai cadangan.`
        : "Gagal sinkron ke server. Gunakan Unduh Rekaman sebagai cadangan.";
    default:
      return "Status rekaman selesai.";
  }
}

export function CompanionSummaryModal({
  open,
  sessionId,
  sessionStatus,
  durationMs,
  newSegmentsCount,
  recordingEnabled,
  recorderState,
  hasLocalBlob,
  endingSession,
  isDark,
  onDownloadRecording,
  onEndSession,
  onClose,
}: CompanionSummaryModalProps) {
  if (!open) return null;

  const cardClass = isDark
    ? "border-white/10 bg-[#121215] text-zinc-100"
    : "border-zinc-200 bg-white text-zinc-900";

  const statBoxClass = isDark
    ? "border-white/10 bg-[#0a0a0c]"
    : "border-zinc-200 bg-zinc-50";

  const secondaryBtnClass = isDark
    ? "border-white/10 bg-white/[0.04] text-zinc-100 hover:bg-white/10"
    : "border-zinc-200 bg-zinc-50 text-zinc-800 hover:bg-zinc-100";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="companion-summary-title"
    >
      <div
        className={`w-full max-w-lg space-y-5 rounded-2xl border p-6 shadow-2xl ${cardClass}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div>
              <h2 id="companion-summary-title" className="text-lg font-semibold">
                Ringkasan Sesi Companion
              </h2>
              <p
                className={`text-xs ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                Perekaman &amp; sesi companion telah dihentikan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup ringkasan"
            className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition-colors cursor-pointer ${secondaryBtnClass}`}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 gap-3">
          <div className={`rounded-xl border p-4 ${statBoxClass}`}>
            <div
              className={`flex items-center gap-1.5 text-xs font-medium ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              <Clock className="h-3.5 w-3.5 text-[#e08238]" />
              Durasi Aktif
            </div>
            <p className="font-mono-code mt-1.5 text-2xl font-bold tabular-nums">
              {formatDuration(durationMs)}
            </p>
          </div>

          <div className={`rounded-xl border p-4 ${statBoxClass}`}>
            <div
              className={`flex items-center gap-1.5 text-xs font-medium ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5 text-[#e08238]" />
              Segmen Baru
            </div>
            <p className="mt-1.5 text-2xl font-bold tabular-nums">
              {newSegmentsCount}
            </p>
          </div>
        </div>

        {/* Server Save Status */}
        <div className={`rounded-xl border p-3.5 text-sm ${statBoxClass}`}>
          <p
            className={`text-xs font-semibold uppercase tracking-wider ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            Status Penyimpanan Audio
          </p>
          <p className="mt-1 text-sm">
            {describeServerSaveStatus(recordingEnabled, recorderState)}
          </p>
        </div>

        {/* Actions */}
        <div className="space-y-2.5">
          {hasLocalBlob && (
            <button
              type="button"
              onClick={onDownloadRecording}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#c96a22] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#b35a17] cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Unduh Rekaman
            </button>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Link
              href={`/session/${encodeURIComponent(sessionId)}`}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors cursor-pointer ${secondaryBtnClass}`}
            >
              <ExternalLink className="h-4 w-4" />
              Buka Studio
            </Link>
            <Link
              href={`/session/${encodeURIComponent(sessionId)}/minutes`}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors cursor-pointer ${secondaryBtnClass}`}
            >
              <FileText className="h-4 w-4" />
              Buka Notulensi
            </Link>
          </div>

          {sessionStatus === "live" && (
            <button
              type="button"
              disabled={endingSession}
              onClick={onEndSession}
              className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors disabled:opacity-55 cursor-pointer ${
                isDark
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
              }`}
            >
              {endingSession ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Power className="h-4 w-4" />
              )}
              Akhiri Sesi
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className={`inline-flex min-h-12 w-full items-center justify-center rounded-xl border px-4 text-sm font-medium transition-colors cursor-pointer ${secondaryBtnClass}`}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
