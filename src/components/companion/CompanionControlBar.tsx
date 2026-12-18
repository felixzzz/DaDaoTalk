"use client";

import { useState } from "react";
import {
  Disc,
  Mic,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Square,
  Type,
  X,
} from "lucide-react";
import type { TranslationDirection } from "@/db/schema";
import type { CompanionMode } from "./CompanionPanels";

export type CompanionRunStatus = "idle" | "running" | "paused";

export interface CompanionControlBarProps {
  companionMode: CompanionMode;
  onModeChange: (mode: CompanionMode) => void;
  runStatus: CompanionRunStatus;
  recordingSupported: boolean;
  recordingEnabled: boolean;
  onToggleRecording: () => void;
  direction: TranslationDirection;
  onDirectionChange: (dir: TranslationDirection) => void;
  showPinyin: boolean;
  onTogglePinyin: () => void;
  micDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (id: string) => void;
  onRefreshDevices: () => void;
  vadRmsThreshold: number;
  onVadThresholdChange: (val: number) => void;
  isDark: boolean;
  isBusy: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
}

const DIRECTION_OPTIONS: { value: TranslationDirection; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "id-to-zh", label: "ID → 繁中" },
  { value: "zh-to-id", label: "繁中 → ID" },
];

export function CompanionControlBar({
  companionMode,
  onModeChange,
  runStatus,
  recordingSupported,
  recordingEnabled,
  onToggleRecording,
  direction,
  onDirectionChange,
  showPinyin,
  onTogglePinyin,
  micDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  vadRmsThreshold,
  onVadThresholdChange,
  isDark,
  isBusy,
  onStart,
  onPause,
  onResume,
  onFinish,
}: CompanionControlBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const isLocked = runStatus !== "idle";

  const footerClass = isDark
    ? "border-white/10 bg-[#121215]/95 text-zinc-100"
    : "border-zinc-200/90 bg-white/95 text-zinc-900";

  const groupBgClass = isDark
    ? "border-white/10 bg-[#0a0a0c]"
    : "border-zinc-200 bg-zinc-100/80";

  const inactiveSegClass = isDark
    ? "text-zinc-400 hover:text-zinc-100"
    : "text-zinc-600 hover:text-zinc-900";

  const activeSegClass = isDark
    ? "bg-[#1c1c21] text-white ring-1 ring-white/15 shadow-xs"
    : "bg-white text-zinc-900 ring-1 ring-zinc-200 shadow-xs";

  const pillBtnClass = isDark
    ? "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10"
    : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100";

  return (
    <>
      <footer className={`shrink-0 border-t px-3 py-2.5 sm:px-5 ${footerClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left group: Mode segmented + Record audio toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Mode Companion"
              className={`inline-flex items-center rounded-xl border p-1 ${groupBgClass}`}
            >
              <button
                type="button"
                disabled={isLocked}
                onClick={() => onModeChange("capture")}
                aria-pressed={companionMode === "capture"}
                className={`inline-flex min-h-12 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer sm:text-sm ${
                  companionMode === "capture"
                    ? activeSegClass
                    : inactiveSegClass
                }`}
              >
                <Mic className="h-4 w-4 text-[#e08238]" />
                <span>Tangkap di Tablet</span>
              </button>
              <button
                type="button"
                disabled={isLocked}
                onClick={() => onModeChange("follow")}
                aria-pressed={companionMode === "follow"}
                className={`inline-flex min-h-12 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer sm:text-sm ${
                  companionMode === "follow" ? activeSegClass : inactiveSegClass
                }`}
              >
                <Radio className="h-4 w-4 text-[#e08238]" />
                <span>Ikuti Operator</span>
              </button>
            </div>

            <div className="flex flex-col">
              <button
                type="button"
                disabled={!recordingSupported || isLocked}
                onClick={onToggleRecording}
                aria-pressed={recordingEnabled}
                title={
                  recordingSupported
                    ? "Aktifkan atau nonaktifkan perekaman audio sesi"
                    : "Browser ini tidak mendukung MediaRecorder"
                }
                className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer sm:text-sm ${
                  recordingEnabled && recordingSupported
                    ? "border-rose-500/40 bg-rose-500/15 text-rose-500 dark:text-rose-400"
                    : pillBtnClass
                }`}
              >
                <Disc
                  className={`h-4 w-4 ${
                    recordingEnabled && recordingSupported
                      ? "text-rose-500"
                      : "opacity-70"
                  }`}
                />
                <span>Rekam audio</span>
              </button>
              {!recordingSupported && (
                <span className="mt-1 text-[11px] text-amber-500">
                  Rekaman audio tidak didukung browser ini
                </span>
              )}
            </div>
          </div>

          {/* Center: Big Primary Touch Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {runStatus === "idle" && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onStart}
                className="inline-flex min-h-12 min-w-[140px] items-center justify-center gap-2 rounded-xl bg-[#c96a22] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#b35a17] disabled:opacity-55 cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Mulai</span>
              </button>
            )}

            {runStatus === "running" && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onPause}
                  className="inline-flex min-h-12 min-w-[120px] items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/15 px-5 text-base font-semibold text-amber-500 transition-colors hover:bg-amber-500/25 disabled:opacity-55 cursor-pointer"
                >
                  <Pause className="h-5 w-5 fill-current" />
                  <span>Jeda</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onFinish}
                  className="inline-flex min-h-12 min-w-[120px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:opacity-55 cursor-pointer"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>Selesai</span>
                </button>
              </>
            )}

            {runStatus === "paused" && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onResume}
                  className="inline-flex min-h-12 min-w-[120px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-55 cursor-pointer"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>Lanjut</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onFinish}
                  className="inline-flex min-h-12 min-w-[120px] items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:opacity-55 cursor-pointer"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>Selesai</span>
                </button>
              </>
            )}
          </div>

          {/* Right group: Direction + Pinyin + Audio Settings */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Arah terjemahan"
              className={`inline-flex items-center rounded-xl border p-1 ${groupBgClass}`}
            >
              {DIRECTION_OPTIONS.map((opt) => {
                const active = direction === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onDirectionChange(opt.value)}
                    aria-pressed={active}
                    className={`min-h-12 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer sm:text-sm ${
                      active ? activeSegClass : inactiveSegClass
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onTogglePinyin}
              aria-pressed={showPinyin}
              className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer sm:text-sm ${
                showPinyin
                  ? "border-[#e08238]/40 bg-[#e08238]/15 text-[#e08238]"
                  : pillBtnClass
              }`}
            >
              <Type className="h-4 w-4" />
              <span>Pinyin</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Pengaturan mikrofon dan VAD"
              title="Pengaturan Audio & VAD"
              className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border px-3 transition-colors cursor-pointer ${pillBtnClass}`}
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>
        </div>
      </footer>

      {/* Audio & VAD Settings Sheet/Modal */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-xs sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="companion-audio-settings-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div
            className={`w-full max-w-md space-y-5 rounded-2xl border p-5 shadow-2xl ${
              isDark
                ? "border-white/10 bg-[#121215] text-zinc-100"
                : "border-zinc-200 bg-white text-zinc-900"
            }`}
          >
            <div className="flex items-center justify-between">
              <h2
                id="companion-audio-settings-title"
                className="text-base font-semibold"
              >
                Pengaturan Audio Tablet
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Tutup pengaturan"
                className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition-colors cursor-pointer ${pillBtnClass}`}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mic device select */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="companion-mic-select"
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    isDark ? "text-zinc-400" : "text-zinc-600"
                  }`}
                >
                  Perangkat Mikrofon
                </label>
                <button
                  type="button"
                  onClick={onRefreshDevices}
                  className="inline-flex min-h-12 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#e08238] hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Segarkan
                </button>
              </div>
              <select
                id="companion-mic-select"
                value={selectedDeviceId}
                disabled={isLocked}
                onChange={(e) => onSelectDevice(e.target.value)}
                className={`min-h-12 w-full rounded-xl border px-3 text-sm focus:border-[#c96a22] focus:outline-none disabled:opacity-55 ${
                  isDark
                    ? "border-white/15 bg-[#0a0a0c] text-zinc-100"
                    : "border-zinc-300 bg-zinc-50 text-zinc-900"
                }`}
              >
                {micDevices.length === 0 ? (
                  <option value="">Mikrofon Default Sistem</option>
                ) : (
                  micDevices.map((dev, i) => (
                    <option key={dev.deviceId || i} value={dev.deviceId}>
                      {dev.label || `Mikrofon ${i + 1}`}
                    </option>
                  ))
                )}
              </select>
              {isLocked && (
                <p className="text-xs text-zinc-500">
                  Hentikan sesi terlebih dahulu untuk mengganti perangkat
                  mikrofon.
                </p>
              )}
            </div>

            {/* VAD sensitivity slider */}
            <div className="space-y-2 border-t border-current/10 pt-4">
              <div className="flex items-center justify-between text-sm">
                <label
                  htmlFor="companion-vad-slider"
                  className="inline-flex items-center gap-2 font-medium"
                >
                  <SlidersHorizontal className="h-4 w-4 text-[#e08238]" />
                  Sensitivitas VAD
                </label>
                <span
                  className={`font-mono-code rounded-md border px-2 py-0.5 text-xs tabular-nums ${
                    isDark
                      ? "border-white/10 bg-[#0a0a0c] text-zinc-300"
                      : "border-zinc-200 bg-zinc-100 text-zinc-700"
                  }`}
                >
                  {vadRmsThreshold.toFixed(3)}
                </span>
              </div>
              <input
                id="companion-vad-slider"
                type="range"
                min={0.004}
                max={0.08}
                step={0.002}
                value={vadRmsThreshold}
                onChange={(e) =>
                  onVadThresholdChange(parseFloat(e.target.value))
                }
                className="h-3 w-full cursor-pointer appearance-none rounded-lg bg-zinc-700/40 accent-[#c96a22]"
              />
              <div
                className={`flex justify-between text-xs ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                <span>Sangat Peka</span>
                <span>Ruangan Ramai</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="min-h-12 w-full rounded-xl bg-[#c96a22] text-sm font-semibold text-white transition-colors hover:bg-[#b35a17] cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </>
  );
}
