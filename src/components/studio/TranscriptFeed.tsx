"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Edit3, Loader2, Radio, Trash2, WifiOff } from "lucide-react";
import type { SegmentData } from "@/hooks/useSessionStream";

export interface TranscriptFeedProps {
  segments: SegmentData[];
  showPinyin: boolean;
  sseConnected: boolean;
  autoScroll: boolean;
  onAutoScrollChange: (enabled: boolean) => void;
  onSaveEdit: (
    segmentId: string,
    draft: { textId: string; textZhTw: string; pinyin: string }
  ) => Promise<void>;
  onDeleteSegment: (segmentId: string) => Promise<void>;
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

export function TranscriptFeed({
  segments,
  showPinyin,
  sseConnected,
  autoScroll,
  onAutoScrollChange,
  onSaveEdit,
  onDeleteSegment,
}: TranscriptFeedProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    textId: "",
    textZhTw: "",
    pinyin: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (autoScroll && segments.length > 0) {
      feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [segments.length, autoScroll]);

  const startEdit = (seg: SegmentData) => {
    setEditingId(seg.id);
    setEditDraft({
      textId: seg.textId,
      textZhTw: seg.textZhTw,
      pinyin: seg.pinyin,
    });
  };

  const handleSave = async (segmentId: string) => {
    setSavingEdit(true);
    try {
      await onSaveEdit(segmentId, editDraft);
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <section className="lg:col-span-8 flex min-h-[600px] flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Canvas Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2 w-2 rounded-full ${
              sseConnected ? "bg-emerald-500" : "bg-[#c96a22] animate-pulse"
            }`}
            title={sseConnected ? "Stream terhubung" : "Menyambung ulang..."}
          />
          <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Transkrip &amp; Terjemahan Langsung
          </h2>
          <span className="font-mono-code rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300">
            {segments.length} segmen
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {!sseConnected && (
            <span className="inline-flex items-center gap-1 text-[#c96a22] dark:text-[#e08238]">
              <WifiOff className="h-3.5 w-3.5" />
              Menyambung...
            </span>
          )}
          <label className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-zinc-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => onAutoScrollChange(e.target.checked)}
              className="rounded border-zinc-300 accent-[#c96a22]"
            />
            <span>Auto-gulir</span>
          </label>
        </div>
      </div>

      {/* Editorial Script Stream */}
      <div className="max-h-[75vh] flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
        {segments.length === 0 ? (
          <div className="space-y-3 py-24 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-500 dark:text-zinc-400">
              <Radio className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Belum ada transkrip pada sesi ini
            </p>
            <p className="mx-auto max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Klik <strong>Mulai Transkrip &amp; Terjemahan</strong> di panel
              kiri atau gunakan tab <strong>Uji Cepat</strong> untuk menguji
              terjemahan teks.
            </p>
          </div>
        ) : (
          segments.map((seg, idx) => {
            const isEditing = editingId === seg.id;
            const isLatest = idx === segments.length - 1;
            return (
              <article
                key={seg.id}
                className={`group relative rounded-2xl border p-4 sm:p-5 transition-colors ${
                  isLatest
                    ? "border-[var(--border-strong)] bg-[var(--bg-canvas)]/75 border-l-[3px] border-l-[#c96a22]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/35 hover:border-[var(--border-strong)]"
                }`}
              >
                {/* Card meta header */}
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-zinc-700 dark:text-zinc-200">
                      #{seg.seq}
                    </span>
                    <span className="font-mono-code text-[11px] tabular-nums">
                      {formatTime(seg.createdAt)}
                    </span>
                    <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      {seg.detectedLang === "zh-TW"
                        ? "繁體中文"
                        : seg.detectedLang === "mixed"
                          ? "Campuran (ID/繁中)"
                          : "Indonesia"}
                    </span>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => startEdit(seg)}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-[#c96a22] dark:hover:text-[#e08238] cursor-pointer"
                        title="Sunting segmen"
                        aria-label={`Sunting segmen #${seg.seq}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteSegment(seg.id)}
                        className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        title="Hapus segmen"
                        aria-label={`Hapus segmen #${seg.seq}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-3">
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                        Bahasa Indonesia
                      </label>
                      <textarea
                        rows={2}
                        value={editDraft.textId}
                        onChange={(e) =>
                          setEditDraft((d) => ({
                            ...d,
                            textId: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                        繁體中文
                      </label>
                      <textarea
                        rows={2}
                        value={editDraft.textZhTw}
                        onChange={(e) =>
                          setEditDraft((d) => ({
                            ...d,
                            textZhTw: e.target.value,
                          }))
                        }
                        className="font-zh mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                        lang="zh-Hant"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                        Pinyin
                      </label>
                      <input
                        type="text"
                        value={editDraft.pinyin}
                        onChange={(e) =>
                          setEditDraft((d) => ({
                            ...d,
                            pinyin: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-zinc-800 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-200"
                      />
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSave(seg.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#c96a22] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-50 cursor-pointer"
                      >
                        {savingEdit ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-300 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                        Bahasa Indonesia
                      </p>
                      <p className="text-sm sm:text-[15px] leading-[1.65] text-zinc-800 dark:text-zinc-200">
                        {seg.textId}
                      </p>
                    </div>
                    <div className="space-y-1 md:border-l md:border-[var(--border-subtle)] md:pl-4">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                        繁體中文
                      </p>
                      <p
                        className="font-zh text-base sm:text-lg font-medium leading-[1.65] text-zinc-900 dark:text-zinc-50"
                        lang="zh-Hant"
                      >
                        {seg.textZhTw}
                      </p>
                      {showPinyin && seg.pinyin && (
                        <p className="text-xs leading-relaxed text-[#c96a22]/90 dark:text-[#e08238]/90">
                          {seg.pinyin}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>
    </section>
  );
}
