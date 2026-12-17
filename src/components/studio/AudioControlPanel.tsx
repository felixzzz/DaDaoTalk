"use client";

import type { FormEvent } from "react";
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
    label: "Mic / Mixer USB",
    desc: "Cocok untuk Mimbar / Ceramah langsung",
    icon: Mic,
  },
  {
    id: "tab" as const,
    label: "Audio Tab Meeting",
    desc: "Tangkap suara Zoom / Meet / Teams di browser",
    icon: Monitor,
  },
  {
    id: "mixed" as const,
    label: "Gabungan (Mic + Meeting)",
    desc: "Rekam suara Anda dan peserta meeting sekaligus",
    icon: Layers,
  },
];

const DIRECTION_OPTIONS: { value: TranslationDirection; label: string }[] = [
  { value: "auto", label: "Auto (ID ↔ 繁中)" },
  { value: "id-to-zh", label: "ID → 繁中" },
  { value: "zh-to-id", label: "繁中 → ID" },
];

export function AudioControlPanel({
  sourceMode,
  onSourceModeChange,
  micDevices,
  selectedDeviceId,
  onSelectDevice,
  onRefreshDevices,
  isRecording,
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
  // AudioCaptureEngine scales VU level as Math.min(1, rms * 4.5)
  const thresholdMarkerPct = Math.min(
    98,
    Math.max(2, vadRmsThreshold * 4.5 * 100)
  );

  const tabOrMixedLevel =
    sourceMode === "mixed" ? levels.mixed : levels.tab;

  return (
    <aside className="lg:col-span-4 space-y-4">
      {/* 1. Audio Capture Control Panel */}
      <section className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Kontrol Audio
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
              isRecording
                ? "bg-rose-50 text-rose-700 border-rose-200/80"
                : isProcessingAI
                  ? "bg-amber-50 text-amber-800 border-amber-200/80"
                  : "bg-zinc-100 text-zinc-600 border-zinc-200/80"
            }`}
          >
            {isRecording ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                Merekam
              </>
            ) : isProcessingAI ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                Memproses AI
              </>
            ) : (
              "Siap Merekam"
            )}
          </span>
        </div>

        {/* Source Selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-600">
            Sumber Audio
          </label>
          <div className="grid grid-cols-1 gap-1.5">
            {SOURCE_OPTIONS.map((item) => {
              const Icon = item.icon;
              const active = sourceMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isRecording}
                  onClick={() => onSourceModeChange(item.id)}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-left transition ${
                    active
                      ? "bg-amber-50/60 border-amber-500/60 text-zinc-900"
                      : "bg-white border-zinc-200/80 text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300"
                  } disabled:opacity-55 disabled:cursor-not-allowed`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      active ? "text-amber-600" : "text-zinc-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold leading-tight">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {item.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Microphone Device Dropdown */}
        {sourceMode !== "tab" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-600">
                Perangkat Mikrofon / Mixer
              </label>
              <button
                type="button"
                onClick={onRefreshDevices}
                className="text-[11px] text-zinc-500 hover:text-amber-700 inline-flex items-center gap-1 transition"
              >
                <RefreshCw className="w-3 h-3" />
                Segarkan
              </button>
            </div>
            <select
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              disabled={isRecording}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 disabled:opacity-55"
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

        {/* Live VU Meter Bars with VAD Threshold Marker */}
        <div className="space-y-2.5 pt-1">
          {sourceMode !== "tab" && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-500">
                <span>Level Mic</span>
                <span className="font-mono tabular-nums text-zinc-600">
                  {Math.round(Math.min(1, levels.mic) * 100)}%
                </span>
              </div>
              <div className="relative h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    levels.mic * 100 >= thresholdMarkerPct
                      ? "bg-emerald-500"
                      : "bg-zinc-300"
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round(levels.mic * 100))}%`,
                  }}
                />
                {/* VAD Threshold Marker */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-600/90 pointer-events-none"
                  style={{ left: `${thresholdMarkerPct}%` }}
                  title={`Ambang VAD (${vadRmsThreshold.toFixed(3)})`}
                />
              </div>
            </div>
          )}

          {sourceMode !== "mic" && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-zinc-500">
                <span>
                  {sourceMode === "mixed"
                    ? "Level Audio Gabungan"
                    : "Level Audio Tab"}
                </span>
                <span className="font-mono tabular-nums text-zinc-600">
                  {Math.round(Math.min(1, tabOrMixedLevel) * 100)}%
                </span>
              </div>
              <div className="relative h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    tabOrMixedLevel * 100 >= thresholdMarkerPct
                      ? "bg-sky-500"
                      : "bg-zinc-300"
                  }`}
                  style={{
                    width: `${Math.min(100, Math.round(tabOrMixedLevel * 100))}%`,
                  }}
                />
                {/* VAD Threshold Marker */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-600/90 pointer-events-none"
                  style={{ left: `${thresholdMarkerPct}%` }}
                  title={`Ambang VAD (${vadRmsThreshold.toFixed(3)})`}
                />
              </div>
            </div>
          )}

          {/* Live VAD Sensitivity Slider */}
          <div className="pt-2 border-t border-zinc-100 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="studio-vad-slider"
                className="inline-flex items-center gap-1.5 font-medium text-zinc-700"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
                Sensitivitas VAD
              </label>
              <span className="font-mono text-[11px] tabular-nums text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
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
              className="w-full h-1.5 bg-zinc-200 rounded-lg appearance-none cursor-pointer accent-amber-600"
            />
            <div className="flex justify-between text-[10px] text-zinc-400">
              <span>Sangat Peka</span>
              <span>Garis amber = ambang suara</span>
              <span>Ruangan Ramai</span>
            </div>
          </div>
        </div>

        {/* Primary Start / Stop Button */}
        <button
          type="button"
          onClick={isRecording ? onStopRecording : onStartRecording}
          className={`w-full py-3 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition ${
            isRecording
              ? "bg-rose-600 hover:bg-rose-700 text-white"
              : "bg-amber-600 hover:bg-amber-700 text-white"
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-4 h-4 fill-current" />
              Hentikan Perekaman
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              Mulai Transkrip & Terjemahan
            </>
          )}
        </button>

        {/* AI Queue status */}
        {(isProcessingAI || queueCount > 0) && (
          <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-zinc-50 text-zinc-700 border border-zinc-200/80">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
              Memproses AI...
            </span>
            {queueCount > 0 && (
              <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                Antrean: {queueCount}/5
              </span>
            )}
          </div>
        )}

        {/* Non-blocking dropped chunks warning */}
        {droppedChunksCount > 0 && (
          <div className="flex items-start justify-between gap-2 text-[11px] px-3 py-2 rounded-lg bg-amber-50/80 text-amber-900 border border-amber-200/80">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Koneksi lambat: {droppedChunksCount} potongan audio terlama
                dilewati agar terjemahan tetap sinkron.
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissDroppedWarning}
              className="text-amber-600 hover:text-amber-800 shrink-0"
              aria-label="Tutup peringatan antrean"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 2. Translation Controls */}
      <section className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs space-y-4">
        <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
          Pengaturan Terjemahan
        </h2>

        {/* Direction selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-600">
            Arah Bahasa
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {DIRECTION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onDirectionChange(opt.value)}
                className={`px-2 py-2 rounded-lg text-xs font-medium border transition ${
                  direction === opt.value
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-white text-zinc-700 border-zinc-200/80 hover:bg-zinc-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Toggle Pinyin */}
        <div className="flex items-center justify-between py-1">
          <span className="text-xs font-medium text-zinc-700 inline-flex items-center gap-1.5">
            <Type className="w-4 h-4 text-zinc-500" />
            Tampilkan Pinyin
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={showPinyin}
            onClick={onTogglePinyin}
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              showPinyin ? "bg-amber-600" : "bg-zinc-300"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                showPinyin ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {/* Quick Context Notes Editor */}
        <div className="space-y-2 pt-2 border-t border-zinc-100">
          <label className="text-xs font-medium text-zinc-600">
            Catatan Konteks Sesi (Nama Pembicara / Topik)
          </label>
          <textarea
            rows={3}
            value={contextNotes}
            onChange={(e) => onContextNotesChange(e.target.value)}
            placeholder="Contoh: Ceramah Pandita Lin tentang Sutra Hati & rapat pembangunan Vihara tahap 2..."
            className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-800 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
          <button
            type="button"
            onClick={onSaveContext}
            disabled={savingContext}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-50 transition"
          >
            {savingContext ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : contextSaved ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {contextSaved ? "Tersimpan" : "Simpan Konteks"}
          </button>
        </div>
      </section>

      {/* 3. Quick Text Test Bar */}
      <section className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs space-y-2.5">
        <div>
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Uji Terjemahan Cepat
          </h2>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Uji akurasi kamus istilah tanpa mikrofon sebelum acara dimulai.
          </p>
        </div>
        <form onSubmit={onManualTextSubmit} className="space-y-2">
          <textarea
            rows={2}
            value={manualText}
            onChange={(e) => onManualTextChange(e.target.value)}
            placeholder="Ketik kalimat Bahasa Indonesia atau 繁體中文..."
            className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-800 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={testingText || !manualText.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-800 border border-zinc-200/80 hover:bg-zinc-200/70 disabled:opacity-50 transition"
          >
            {testingText ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Menerjemahkan...
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                Uji Terjemahan
              </>
            )}
          </button>
        </form>
      </section>
    </aside>
  );
}
