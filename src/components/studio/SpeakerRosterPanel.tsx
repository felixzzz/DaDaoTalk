"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  Edit3,
  Loader2,
  Mic,
  Monitor,
  Pin,
  PinOff,
  Plus,
  Users,
  X,
} from "lucide-react";
import type { SpeakerProfile } from "@/db/schema";
import { getSpeakerColorClasses } from "@/lib/speakers";

export interface SpeakerRosterPanelProps {
  speakers: SpeakerProfile[];
  pinnedSpeakerId: string | null;
  onTogglePin: (speakerId: string) => void;
  onAddSpeaker: (label: string, voiceHint: string) => Promise<void>;
  onRenameSpeaker: (speakerId: string, label: string) => Promise<void>;
}

export function SpeakerRosterPanel({
  speakers,
  pinnedSpeakerId,
  onTogglePin,
  onAddSpeaker,
  onRenameSpeaker,
}: SpeakerRosterPanelProps) {
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newHint, setNewHint] = useState("");
  const [submittingAdd, setSubmittingAdd] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [savingRename, setSavingRename] = useState(false);

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label || submittingAdd) return;
    setSubmittingAdd(true);
    try {
      await onAddSpeaker(label, newHint.trim());
      setNewLabel("");
      setNewHint("");
      setAdding(false);
    } finally {
      setSubmittingAdd(false);
    }
  };

  const startRename = (spk: SpeakerProfile) => {
    setEditingId(spk.id);
    setRenameDraft(spk.label);
  };

  const handleRenameSubmit = async (speakerId: string) => {
    const label = renameDraft.trim();
    if (!label || savingRename) return;
    setSavingRename(true);
    try {
      await onRenameSpeaker(speakerId, label);
      setEditingId(null);
    } finally {
      setSavingRename(false);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-amber-600" />
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Daftar Pembicara ({speakers.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 transition"
        >
          {adding ? (
            <>
              <X className="w-3 h-3" />
              Tutup
            </>
          ) : (
            <>
              <Plus className="w-3 h-3" />
              Tambah
            </>
          )}
        </button>
      </div>

      <p className="text-[11px] text-zinc-500 leading-relaxed">
        AI otomatis mengenali pembicara baru. Klik <strong>Rename</strong>{" "}
        untuk memperbarui nama di seluruh transkrip, atau{" "}
        <strong>Pin</strong> untuk mengunci pembicara aktif di mimbar.
      </p>

      {adding && (
        <form
          onSubmit={(e) => void handleAddSubmit(e)}
          className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-2"
        >
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Nama pembicara (mis. Pandita Lin / Pak Budi)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
          <input
            type="text"
            value={newHint}
            onChange={(e) => setNewHint(e.target.value)}
            placeholder="Ciri suara/peran opsional (mis. pria, Mandarin Taiwan)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={submittingAdd || !newLabel.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 transition"
          >
            {submittingAdd ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            Simpan Pembicara
          </button>
        </form>
      )}

      {speakers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 px-3 py-4 text-center text-[11px] text-zinc-400">
          Belum ada pembicara terdeteksi. Mulai rekam atau tambahkan nama di atas
          sebelum sesi dimulai.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
          {speakers.map((spk) => {
            const styles = getSpeakerColorClasses(spk.color);
            const isPinned = pinnedSpeakerId === spk.id;
            const isEditing = editingId === spk.id;

            return (
              <div
                key={spk.id}
                className={`rounded-lg border p-2 transition ${
                  isPinned
                    ? "border-amber-400 bg-amber-50/60"
                    : "border-zinc-200/80 bg-zinc-50/40"
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleRenameSubmit(spk.id);
                        } else if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                      autoFocus
                      className="flex-1 min-w-0 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                    />
                    <button
                      type="button"
                      disabled={savingRename || !renameDraft.trim()}
                      onClick={() => void handleRenameSubmit(spk.id)}
                      className="p-1.5 rounded-md bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                      title="Simpan nama"
                    >
                      {savingRename ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1.5 rounded-md bg-zinc-200 text-zinc-700 hover:bg-zinc-300"
                      title="Batal"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${styles.pill}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${styles.dot}`}
                          />
                          <span className="truncate max-w-[140px]">
                            {spk.label}
                          </span>
                        </span>
                        {spk.channel === "mic" && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500"
                            title="Terdeteksi dari Mic Lokal"
                          >
                            <Mic className="w-3 h-3" />
                            Lokal
                          </span>
                        )}
                        {spk.channel === "tab" && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] text-sky-600"
                            title="Terdeteksi dari Audio Tab Meeting"
                          >
                            <Monitor className="w-3 h-3" />
                            Online
                          </span>
                        )}
                      </div>
                      {spk.voiceHint && (
                        <p className="mt-1 text-[10px] text-zinc-500 truncate">
                          {spk.voiceHint}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePin(spk.id)}
                        className={`p-1.5 rounded-md text-xs transition ${
                          isPinned
                            ? "bg-amber-600 text-white"
                            : "text-zinc-400 hover:text-amber-700 hover:bg-amber-50"
                        }`}
                        title={
                          isPinned
                            ? "Lepas kunci pembicara aktif"
                            : "Kunci sebagai pembicara aktif"
                        }
                      >
                        {isPinned ? (
                          <PinOff className="w-3.5 h-3.5" />
                        ) : (
                          <Pin className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(spk)}
                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-800 hover:bg-zinc-200/70 transition"
                        title="Ubah nama pembicara (rename semua segmen)"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
