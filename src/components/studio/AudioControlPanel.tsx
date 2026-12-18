"use client";

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  Layers,
  Loader2,
  Mic,
  Monitor,
  RefreshCw,
  Save,
  Send,
  SlidersHorizontal,
  Square,
  Type,
  X,
} from "lucide-react";
import type { TranslationDirection } from "@/db/schema";
import type { AudioLevels, AudioSourceMode } from "@/lib/audio/capture-engine";

export interface AudioControlPanelProps {
  sourceMode: AudioSourceMode;
  onSourceModeChange: (mode: AudioSourceMode) => void;
  micDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onRefreshDevices: () => void;
  isRecording: boolean;
  streamingStatus?: "idle" | "connecting" | "connected" | "sleeping" | "error";
  onStartRecording: () => void;
  onStopRecording: () => void;
  levels: AudioLevels;
  vadRmsThreshold: number;
  onVadThresholdChange: (threshold: number) => void;
  isProcessingAI: boolean;
  queueCount: number;
  droppedChunksCount: number;
  onDismissDroppedWarning: () => void;
  direction: TranslationDirection;
  onDirectionChange: (dir: TranslationDirection) => void;
  showPinyin: boolean;
  onTogglePinyin: () => void;
  contextNotes: string;
  onContextNotesChange: (value: string) => void;
  onSaveContext: () => void;
  savingContext: boolean;
  contextSaved: boolean;
  manualText: string;
  onManualTextChange: (value: string) => void;
  onManualTextSubmit: (e: FormEvent) => void;
  testingText: boolean;
}

const SOURCE_OPTIONS = [
  {
    id: "mic" as const,
    shortLabel: "Mic / Mixer",
    desc: "Cocok untuk Mimbar / Ceramah langsung",
    icon: Mic,
  },
  {
    id: "tab" as const,
    shortLabel: "Audio Tab",
    desc: "Tangkap suara Zoom / Meet / Teams di browser",
    icon: Monitor,
  },
  {
    id: "mixed" as const,
    shortLabel: "Gabungan",
    desc: "Rekam suara Anda dan peserta meeting sekaligus",
    icon: Layers,
  },
];

const DIRECTION_OPTIONS: { value: TranslationDirection; label: string }[] = [
  { value: "auto", label: "Auto (ID ↔ 繁中)" },
  { value: "id-to-zh", label: "ID → 繁中" },
  { value: "zh-to-id", label: "繁中 → ID" },
];

const SEGMENT_COUNT = 20;

function SegmentedLevelMeter({
  label,
  level,
  thresholdPct,
  activeColor,
}: {
  label: string;
  level: number;
  thresholdPct: number;
  activeColor: "emerald" | "sky";
}) {
  const clampedPct = Math.min(100, Math.max(0, Math.round(level * 100)));
  const activeBars = Math.round((clampedPct / 100) * SEGMENT_COUNT);
  const thresholdBarIdx = Math.min(
    SEGMENT_COUNT - 1,
    Math.max(0, Math.floor((thresholdPct / 100) * SEGMENT_COUNT))
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-zinc-600 dark:text-zinc-400">
          {label}
        </span>
        <span className="font-mono-code tabular-nums text-zinc-500 dark:text-zinc-400">
          {clampedPct}%
        </span>
      </div>
      <div
        className="relative flex h-5 items-center gap-[3px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-1"
        aria-label={`${label}: ${clampedPct}%`}
      >
        {Array.from({ length: SEGMENT_COUNT }).map((_, i) => {
          const isLit = i < activeBars;
          const isAboveThreshold = i >= thresholdBarIdx;
          let barClass = "bg-zinc-200 dark:bg-zinc-800";
          if (isLit) {
            if (!isAboveThreshold) {
              barClass = "bg-zinc-400 dark:bg-zinc-600";
            } else if (activeColor === "sky") {
              barClass = "bg-sky-500";
            } else {
              barClass = "bg-emerald-500";
            }
          }
          return (
            <span
              key={i}
              className={`h-full flex-1 rounded-[2px] transition-colors duration-75 ${barClass}`}
            />
          );
        })}
        {/* VAD Threshold Marker */}
        <div
          className="pointer-events-none absolute top-0.5 bottom-0.5 w-0.5 rounded-full bg-[#c96a22] dark:bg-[#e08238]"
          style={{ left: `${thresholdPct}%` }}
        />
      </div>
    </div>
  );
}

export function AudioControlPanel({
  sourceMode,
  onSourceModeChange,
  micDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  isRecording,
  streamingStatus,
  onStartRecording,
  onStopRecording,
  levels,
  vadRmsThreshold,
  onVadThresholdChange,
  isProcessingAI,
  queueCount,
  droppedChunksCount,
  onDismissDroppedWarning,
  direction,
  onDirectionChange,
  showPinyin,
  onTogglePinyin,
  contextNotes,
  onContextNotesChange,
  onSaveContext,
  savingContext,
  contextSaved,
  manualText,
  onManualTextChange,
  onManualTextSubmit,
  testingText,
}: AudioControlPanelProps) {
  const [secondaryTab, setSecondaryTab] = useState<"translation" | "test">(
    "translation"
  );

  // AudioCaptureEngine scales VU level as Math.min(1, rms * 4.5)
  const thresholdMarkerPct = Math.min(
    98,
    Math.max(2, vadRmsThreshold * 4.5 * 100)
  );

  const tabOrMixedLevel =
    sourceMode === "mixed" ? levels.mixed : levels.tab;

  const activeSourceMeta =
    SOURCE_OPTIONS.find((item) => item.id === sourceMode) ?? SOURCE_OPTIONS[0];

  return (
    <aside className="lg:col-span-4 space-y-4">
      {/* 1. Audio Capture Console */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            Kontrol Audio
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              isRecording && streamingStatus === "sleeping"
                ? "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                : isRecording && streamingStatus === "connecting"
                  ? "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  : isRecording
                    ? "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    : isProcessingAI
                      ? "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300"
            }`}
          >
            {isRecording && streamingStatus === "sleeping" ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                Auto-Sleep (0 kredit)
              </>
            ) : isRecording && streamingStatus === "connecting" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Menghubungkan...
              </>
            ) : isRecording ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                {streamingStatus === "connected" ? "Streaming" : "Merekam"}
              </>
            ) : isProcessingAI ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Memproses AI
              </>
            ) : (
              "Siap Merekam"
            )}
          </span>
        </div>

        {/* Segmented Source Selector */}
        <div className="space-y-2">
          <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Sumber Audio
          </label>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
            {SOURCE_OPTIONS.map((item) => {
              const Icon = item.icon;
              const active = sourceMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => onSourceModeChange(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                    active
                      ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active
                        ? "text-[#c96a22] dark:text-[#e08238]"
                        : "text-zinc-400"
                    }`}
                  />
                  <span className="truncate">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {activeSourceMeta.desc}
          </p>
        </div>

        {/* Microphone Device Dropdown */}
        {sourceMode !== "tab" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="studio-mic-select"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Perangkat Mikrofon / Mixer
              </label>
              <button
                type="button"
                onClick={onRefreshDevices}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-[#c96a22] dark:text-zinc-400 dark:hover:text-[#e08238] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" />
                Segarkan
              </button>
            </div>
            <select
              id="studio-mic-select"
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              disabled={isRecording}
              className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100 disabled:opacity-55"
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
          </div>
        )}

        {/* Segmented Acoustic Level Visualizers + VAD Threshold */}
        <div className="space-y-3 pt-1">
          {sourceMode !== "tab" && (
            <SegmentedLevelMeter
              label="Level Mic"
              level={levels.mic}
              thresholdPct={thresholdMarkerPct}
              activeColor="emerald"
            />
          )}

          {sourceMode !== "mic" && (
            <SegmentedLevelMeter
              label={
                sourceMode === "mixed"
                  ? "Level Audio Gabungan"
                  : "Level Audio Tab"
              }
              level={tabOrMixedLevel}
              thresholdPct={thresholdMarkerPct}
              activeColor="sky"
            />
          )}

          {/* Live VAD Sensitivity Slider */}
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="studio-vad-slider"
                className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                Sensitivitas VAD
              </label>
              <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300">
                {vadRmsThreshold.toFixed(3)}
              </span>
            </div>
            <input
              id="studio-vad-slider"
              type="range"
              min={0.004}
              max={0.08}
              step={0.002}
              value={vadRmsThreshold}
              onChange={(e) => onVadThresholdChange(parseFloat(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-[#c96a22] dark:bg-zinc-800"
            />
            <div className="flex justify-between text-[10px] text-zinc-400 dark:text-zinc-500">
              <span>Sangat Peka</span>
              <span>Garis amber = ambang</span>
              <span>Ruangan Ramai</span>
            </div>
          </div>
        </div>

        {/* Primary Start / Stop Recording CTA */}
        <button
          type="button"
          onClick={isRecording ? onStopRecording : onStartRecording}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c96a22]/40 ${
            isRecording
              ? "bg-rose-600 hover:bg-rose-700"
              : "bg-[#c96a22] hover:bg-[#b35a17]"
          }`}
        >
          {isRecording ? (
            <>
              <Square className="h-4 w-4 fill-current" />
              Hentikan Perekaman
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              Mulai Transkrip &amp; Terjemahan
            </>
          )}
        </button>

        {/* AI Queue status */}
        {(isProcessingAI || queueCount > 0) && (
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-700 dark:text-zinc-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22] dark:text-[#e08238]" />
              Memproses AI...
            </span>
            {queueCount > 0 && (
              <span className="font-mono-code text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                Antrean: {queueCount}/5
              </span>
            )}
          </div>
        )}

        {/* Non-blocking dropped chunks warning */}
        {droppedChunksCount > 0 && (
          <div className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
              <span>
                Koneksi lambat: {droppedChunksCount} potongan audio terlama
                dilewati agar terjemahan tetap sinkron.
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissDroppedWarning}
              className="shrink-0 text-[#c96a22] hover:opacity-75 cursor-pointer"
              aria-label="Tutup peringatan antrean"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 2. Calm Tabbed Secondary Panel: Pengaturan Terjemahan | Uji Cepat */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
          <button
            type="button"
            onClick={() => setSecondaryTab("translation")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              secondaryTab === "translation"
                ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            Terjemahan
          </button>
          <button
            type="button"
            onClick={() => setSecondaryTab("test")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              secondaryTab === "test"
                ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            Uji Cepat
          </button>
        </div>

        {secondaryTab === "translation" ? (
          <div className="space-y-4">
            {/* Direction selector */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Arah Bahasa
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {DIRECTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onDirectionChange(opt.value)}
                    className={`rounded-xl border px-2 py-2 text-[11px] font-medium transition-colors cursor-pointer ${
                      direction === opt.value
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-700 hover:bg-[var(--bg-subtle)] dark:text-zinc-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Toggle Pinyin */}
            <div className="flex items-center justify-between py-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                <Type className="h-4 w-4 text-zinc-400" />
                Tampilkan Pinyin
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showPinyin}
                aria-label="Tampilkan Pinyin"
                onClick={onTogglePinyin}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  showPinyin
                    ? "bg-[#c96a22]"
                    : "bg-zinc-300 dark:bg-zinc-700"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    showPinyin ? "translate-x-4.5" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {/* Quick Context Notes Editor */}
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <label
                htmlFor="studio-context-notes"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Catatan Konteks Sesi
              </label>
              <textarea
                id="studio-context-notes"
                rows={3}
                value={contextNotes}
                onChange={(e) => onContextNotesChange(e.target.value)}
                placeholder="Contoh: Ceramah Pandita Lin tentang Sutra Hati & rapat pembangunan Vihara tahap 2..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={onSaveContext}
                disabled={savingContext}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                {savingContext ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : contextSaved ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {contextSaved ? "Tersimpan" : "Simpan Konteks"}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Uji akurasi kamus istilah tanpa mikrofon sebelum acara dimulai.
            </p>
            <form onSubmit={onManualTextSubmit} className="space-y-2.5">
              <textarea
                rows={3}
                value={manualText}
                onChange={(e) => onManualTextChange(e.target.value)}
                placeholder="Ketik kalimat Bahasa Indonesia atau 繁體中文..."
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={testingText || !manualText.trim()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:opacity-50 cursor-pointer"
              >
                {testingText ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Menerjemahkan...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    Uji Terjemahan
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </section>
    </aside>
  );
}
