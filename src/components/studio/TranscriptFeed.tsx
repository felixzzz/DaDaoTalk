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
    <section className="lg:col-span-8 bg-white rounded-xl border border-zinc-200/80 shadow-xs flex flex-col min-h-[600px]">
      <div className="px-5 py-3.5 border-b border-zinc-200/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-zinc-900">
            Feed Transkrip & Terjemahan Langsung
          </h2>
          <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600">
            {segments.length} segmen
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          {!sseConnected && (
            <span className="inline-flex items-center gap-1 text-amber-600">
              <WifiOff className="w-3.5 h-3.5" />
              Menyambung...
            </span>
          )}
          <label className="inline-flex items-center gap-1.5 text-zinc-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => onAutoScrollChange(e.target.checked)}
              className="rounded border-zinc-300 text-amber-600 focus:ring-amber-500 accent-amber-600"
            />
            Auto-gulir
          </label>
        </div>
      </div>

      <div className="flex-1 p-4 sm:p-5 space-y-3 overflow-y-auto max-h-[75vh]">
        {segments.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-zinc-100 text-zinc-500 border border-zinc-200/80 flex items-center justify-center mx-auto">
              <Radio className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-zinc-700">
              Belum ada transkrip pada sesi ini.
            </p>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto leading-relaxed">
              Klik <strong>Mulai Transkrip & Terjemahan</strong> di panel kiri
              atau gunakan kolom <strong>Uji Terjemahan Cepat</strong>.
            </p>
          </div>
        ) : (
          segments.map((seg) => {
            const isEditing = editingId === seg.id;
            return (
              <article
                key={seg.id}
                className="rounded-xl border border-zinc-200/80 p-4 hover:border-zinc-300 transition bg-zinc-50/40"
              >
                {/* Card meta header */}
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2 text-xs text-zinc-500">
                    <span className="font-mono tabular-nums font-medium text-zinc-700 bg-white border border-zinc-200/80 px-2 py-0.5 rounded-md">
                      #{seg.seq}
                    </span>
                    <span className="tabular-nums">
                      {formatTime(seg.createdAt)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-600 font-medium text-[11px]">
                      {seg.detectedLang === "zh-TW"
                        ? "繁體中文"
                        : seg.detectedLang === "mixed"
                          ? "Campuran (ID/繁中)"
                          : "Indonesia"}
                    </span>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEdit(seg)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-700 hover:bg-amber-50 transition"
                        title="Sunting segmen"
                        aria-label={`Sunting segmen #${seg.seq}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteSegment(seg.id)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        title="Hapus segmen"
                        aria-label={`Hapus segmen #${seg.seq}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600">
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
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600">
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
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-900 font-zh focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                        lang="zh-Hant"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-zinc-600">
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
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSave(seg.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 disabled:opacity-50 transition"
                      >
                        {savingEdit ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-700 text-xs font-medium hover:bg-zinc-200 transition"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Bahasa Indonesia
                      </p>
                      <p className="text-sm sm:text-[15px] text-zinc-800 leading-relaxed">
                        {seg.textId}
                      </p>
                    </div>
                    <div className="space-y-1 md:border-l md:border-zinc-200/80 md:pl-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        繁體中文
                      </p>
                      <p
                        className="text-base sm:text-lg font-medium text-zinc-900 leading-relaxed font-zh"
                        lang="zh-Hant"
                      >
                        {seg.textZhTw}
                      </p>
                      {showPinyin && seg.pinyin && (
                        <p className="text-xs text-zinc-500 leading-relaxed">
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
