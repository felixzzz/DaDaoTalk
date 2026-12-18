"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Plus,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { SessionRecorderSnapshot } from "@/lib/audio/session-recorder";
import { formatDuration } from "@/lib/companion/stopwatch";

export interface CompanionTopBarProps {
  sessionId: string;
  title: string;
  sseConnected: boolean;
  elapsedMs: number;
  isDark: boolean;
  fontStep: number;
  isFullscreen: boolean;
  vuLevel: number;
  recorderState: SessionRecorderSnapshot | null;
  recordingEnabled: boolean;
  onDecrementFont: () => void;
  onIncrementFont: () => void;
  onToggleTheme: () => void;
  onToggleFullscreen: () => void;
}

function getUploadStatusInfo(snapshot: SessionRecorderSnapshot): {
  label: string;
  toneClass: string;
} {
  switch (snapshot.uploadState) {
    case "synced":
      return {
        label: "Tersinkron",
        toneClass: "text-emerald-500 dark:text-emerald-400",
      };
    case "uploading":
      return {
        label: `Mengunggah ${snapshot.pendingChunks}`,
        toneClass: "text-amber-500 dark:text-amber-400",
      };
    case "local-only":
      return {
        label: "Lokal saja",
        toneClass: "text-sky-500 dark:text-sky-400",
      };
    case "error":
      return {
        label: "Gagal",
        toneClass: "text-rose-500 dark:text-rose-400",
      };
    default:
      return {
        label: "Siap",
        toneClass: "text-zinc-400",
      };
  }
}

export function CompanionTopBar({
  sessionId,
  title,
  sseConnected,
  elapsedMs,
  isDark,
  fontStep,
  isFullscreen,
  vuLevel,
  recorderState,
  recordingEnabled,
  onDecrementFont,
  onIncrementFont,
  onToggleTheme,
  onToggleFullscreen,
}: CompanionTopBarProps) {
  const clampedVuPct = Math.min(100, Math.max(0, Math.round(vuLevel * 100)));
  const showRecBadge =
    recordingEnabled &&
    recorderState !== null &&
    (recorderState.status === "recording" || recorderState.status === "paused");
  const uploadInfo = recorderState ? getUploadStatusInfo(recorderState) : null;

  const surfaceClass = isDark
    ? "border-white/10 bg-[#121215]/95 text-zinc-100"
    : "border-zinc-200/90 bg-white/95 text-zinc-900";

  const btnBaseClass = isDark
    ? "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10"
    : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100";

  return (
    <header
      className={`shrink-0 border-b px-3 py-2 sm:px-5 ${surfaceClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Back to Studio + Title + SSE Status */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
          <Link
            href={`/session/${encodeURIComponent(sessionId)}`}
            className={`inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer ${btnBaseClass}`}
            title="Kembali ke Studio Operator"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Studio</span>
          </Link>

          <div className="flex min-w-0 items-center gap-2">
            <span
              title={
                sseConnected
                  ? "Terhubung ke stream sesi"
                  : "Koneksi stream terputus, menyambung ulang..."
              }
              aria-label={
                sseConnected ? "Stream terhubung" : "Stream terputus"
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                sseConnected
                  ? isDark
                    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : isDark
                    ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
                    : "border-amber-200 bg-amber-50 text-amber-700"
              }`}
            >
              {sseConnected ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span
                className={`h-2 w-2 rounded-full ${
                  sseConnected
                    ? "bg-emerald-500"
                    : "bg-amber-500 animate-pulse"
                }`}
              />
            </span>

            <h1 className="truncate text-sm font-semibold tracking-tight sm:text-base">
              {title}
            </h1>
          </div>
        </div>

        {/* Center/Right: Stopwatch + REC + VU Meter + Display Tools */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Stopwatch */}
          <div
            className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-3.5 font-mono-code text-base font-semibold tabular-nums sm:text-lg ${
              isDark
                ? "border-white/10 bg-[#0a0a0c] text-zinc-100"
                : "border-zinc-200 bg-zinc-50 text-zinc-900"
            }`}
            aria-label={`Durasi sesi ${formatDuration(elapsedMs)}`}
          >
            {formatDuration(elapsedMs)}
          </div>

          {/* REC Badge + Upload Status */}
          {showRecBadge && recorderState && uploadInfo && (
            <div
              className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-3 text-xs font-medium ${
                isDark
                  ? "border-rose-500/30 bg-rose-500/10 text-zinc-100"
                  : "border-rose-200 bg-rose-50 text-zinc-900"
              }`}
            >
              <span className="inline-flex items-center gap-1.5 font-bold tracking-wider text-rose-500">
                <span
                  className={`h-2.5 w-2.5 rounded-full bg-rose-500 ${
                    recorderState.status === "recording" ? "animate-pulse" : ""
                  }`}
                />
                {recorderState.status === "recording" ? "REC" : "JEDA"}
              </span>
              <span className="font-mono-code tabular-nums opacity-85">
                {formatDuration(recorderState.durationMs)}
              </span>
              <span className={`font-semibold ${uploadInfo.toneClass}`}>
                · {uploadInfo.label}
              </span>
            </div>
          )}

          {/* Compact VU Meter */}
          <div
            className={`hidden min-h-12 items-center gap-2 rounded-xl border px-3 sm:inline-flex ${
              isDark
                ? "border-white/10 bg-[#0a0a0c]"
                : "border-zinc-200 bg-zinc-50"
            }`}
            title={`Level audio: ${clampedVuPct}%`}
            aria-label={`Level audio ${clampedVuPct} persen`}
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider opacity-60">
              VU
            </span>
            <div className="flex h-3 w-16 items-center gap-0.5">
              {Array.from({ length: 8 }).map((_, idx) => {
                const active = clampedVuPct >= ((idx + 1) / 8) * 100 - 6;
                const barTone = !active
                  ? isDark
                    ? "bg-zinc-800"
                    : "bg-zinc-200"
                  : idx >= 6
                    ? "bg-amber-500"
                    : "bg-emerald-500";
                return (
                  <span
                    key={idx}
                    className={`h-full flex-1 rounded-xs transition-colors duration-75 ${barTone}`}
                  />
                );
              })}
            </div>
          </div>

          {/* Font size A- / A+ */}
          <div
            className={`inline-flex items-center overflow-hidden rounded-xl border ${
              isDark ? "border-white/10" : "border-zinc-200"
            }`}
          >
            <button
              type="button"
              onClick={onDecrementFont}
              disabled={fontStep <= 0}
              aria-label="Perkecil ukuran teks"
              title="Perkecil ukuran teks"
              className={`inline-flex min-h-12 min-w-12 items-center justify-center gap-0.5 px-3 text-sm font-semibold transition-colors disabled:opacity-35 cursor-pointer ${btnBaseClass} border-0 border-r`}
            >
              <Minus className="h-4 w-4" />
              <span>A</span>
            </button>
            <button
              type="button"
              onClick={onIncrementFont}
              disabled={fontStep >= 5}
              aria-label="Perbesar ukuran teks"
              title="Perbesar ukuran teks"
              className={`inline-flex min-h-12 min-w-12 items-center justify-center gap-0.5 px-3 text-sm font-semibold transition-colors disabled:opacity-35 cursor-pointer ${btnBaseClass} border-0`}
            >
              <span>A</span>
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              isDark ? "Aktifkan tema terang" : "Aktifkan tema gelap"
            }
            title={isDark ? "Tema Terang" : "Tema Gelap"}
            className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border px-3 transition-colors cursor-pointer ${btnBaseClass}`}
          >
            {isDark ? (
              <Sun className="h-5 w-5 text-amber-400" />
            ) : (
              <Moon className="h-5 w-5 text-zinc-700" />
            )}
          </button>

          {/* Fullscreen Toggle */}
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? "Keluar layar penuh" : "Layar penuh"}
            title={isFullscreen ? "Keluar Layar Penuh" : "Layar Penuh"}
            className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border px-3 transition-colors cursor-pointer ${btnBaseClass}`}
          >
            {isFullscreen ? (
              <Minimize className="h-5 w-5" />
            ) : (
              <Maximize className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
