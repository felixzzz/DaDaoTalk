"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { GlossaryCategory } from "@/db/schema";
import { CATEGORY_META, CategoryBadge } from "@/components/StatusBadge";

interface GlossaryTerm {
  id: string;
  termId: string;
  termZhTw: string;
  pinyin: string;
  category: GlossaryCategory;
  notes: string;
  isActive: boolean;
  updatedAt?: string;
}

type CategoryFilter = "all" | GlossaryCategory;

const CATEGORY_TABS: Array<{ key: CategoryFilter; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "yiguandao", label: "Yi Guan Dao" },
  { key: "buddha_dharma", label: "Buddha Dharma" },
  { key: "confucianism", label: "Konfusianisme" },
  { key: "construction", label: "Proyek Pembangunan" },
  { key: "general", label: "Umum" },
];

const EMPTY_FORM = {
  termId: "",
  termZhTw: "",
  pinyin: "",
  category: "yiguandao" as GlossaryCategory,
  notes: "",
  isActive: true,
};

function escapeCsvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export default function GlossaryPage() {
  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("all");
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadTerms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/glossary", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat kamus istilah.");
      const data = await res.json();
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.terms)
          ? data.terms
          : Array.isArray(data?.items)
            ? data.items
            : [];
      setTerms(list);
    } catch {
      setBanner({
        type: "error",
        text: "Gagal memuat daftar kamus istilah dari server.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const filteredTerms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return terms.filter((t) => {
      if (activeCategory !== "all" && t.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        t.termId.toLowerCase().includes(q) ||
        t.termZhTw.toLowerCase().includes(q) ||
        t.pinyin.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
      );
    });
  }, [terms, activeCategory, searchQuery]);

  const activeCount = useMemo(
    () => terms.filter((t) => t.isActive).length,
    [terms]
  );

  const openAddModal = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      category: activeCategory === "all" ? "yiguandao" : activeCategory,
    });
    setModalOpen(true);
  };

  const openEditModal = (term: GlossaryTerm) => {
    setEditingId(term.id);
    setForm({
      termId: term.termId,
      termZhTw: term.termZhTw,
      pinyin: term.pinyin || "",
      category: term.category || "general",
      notes: term.notes || "",
      isActive: term.isActive,
    });
    setModalOpen(true);
  };

  const handleSaveTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.termId.trim() || !form.termZhTw.trim()) {
      setBanner({
        type: "error",
        text: "Istilah Bahasa Indonesia dan 繁體中文 wajib diisi.",
      });
      return;
    }

    setSaving(true);
    setBanner(null);
    try {
      const payload = {
        termId: form.termId.trim(),
        termZhTw: form.termZhTw.trim(),
        pinyin: form.pinyin.trim(),
        category: form.category,
        notes: form.notes.trim(),
        isActive: form.isActive,
      };

      const url = editingId ? `/api/glossary/${editingId}` : "/api/glossary";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data?.error || "Gagal menyimpan istilah.",
        });
        return;
      }

      setModalOpen(false);
      setBanner({
        type: "success",
        text: editingId
          ? "Istilah berhasil diperbarui."
          : "Istilah baru berhasil ditambahkan ke kamus global.",
      });
      await loadTerms();
    } catch {
      setBanner({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan istilah.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (term: GlossaryTerm) => {
    const nextActive = !term.isActive;
    setTerms((prev) =>
      prev.map((item) =>
        item.id === term.id ? { ...item, isActive: nextActive } : item
      )
    );
    try {
      const res = await fetch(`/api/glossary/${term.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      if (!res.ok) {
        throw new Error("Update failed");
      }
    } catch {
      setTerms((prev) =>
        prev.map((item) =>
          item.id === term.id ? { ...item, isActive: term.isActive } : item
        )
      );
      setBanner({
        type: "error",
        text: "Gagal mengubah status aktif istilah.",
      });
    }
  };

  const handleDelete = async (term: GlossaryTerm) => {
    const ok = window.confirm(
      `Hapus istilah "${term.termId}" (${term.termZhTw}) dari kamus global?`
    );
    if (!ok) return;

    setBusyAction(term.id);
    try {
      const res = await fetch(`/api/glossary/${term.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      setTerms((prev) => prev.filter((item) => item.id !== term.id));
      setBanner({
        type: "success",
        text: `Istilah "${term.termId}" telah dihapus.`,
      });
    } catch {
      setBanner({ type: "error", text: "Gagal menghapus istilah." });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetDefaults = async () => {
    const ok = window.confirm(
      "Muat ulang istilah bawaan (Yi Guan Dao, Buddha Dharma, Konfusianisme, dan Proyek Pembangunan)? Istilah bawaan yang hilang atau diubah akan dikembalikan."
    );
    if (!ok) return;

    setBusyAction("reset");
    setBanner(null);
    try {
      const res = await fetch("/api/glossary/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_defaults" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Gagal memuat ulang istilah bawaan.");
      }
      await loadTerms();
      setBanner({
        type: "success",
        text: "Istilah bawaan berhasil dimuat ulang.",
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal memuat ulang istilah bawaan.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportJson = () => {
    const payload = terms.map(
      ({ termId, termZhTw, pinyin, category, notes, isActive }) => ({
        termId,
        termZhTw,
        pinyin,
        category,
        notes,
        isActive,
      })
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kamus-istilah-dadaotalk.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const headers = [
      "termId",
      "termZhTw",
      "pinyin",
      "category",
      "notes",
      "isActive",
    ];
    const rows = terms.map((t) =>
      [
        escapeCsvCell(t.termId),
        escapeCsvCell(t.termZhTw),
        escapeCsvCell(t.pinyin || ""),
        escapeCsvCell(t.category),
        escapeCsvCell(t.notes || ""),
        t.isActive ? "true" : "false",
      ].join(",")
    );
    const csv = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "kamus-istilah-dadaotalk.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyAction("import");
    setBanner(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : null;

      if (!items || items.length === 0) {
        throw new Error(
          "Format JSON tidak valid. Gunakan array objek berisi { termId, termZhTw, pinyin, category, notes }."
        );
      }

      const res = await fetch("/api/glossary/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Gagal mengimpor kamus JSON.");
      }

      await loadTerms();
      setBanner({
        type: "success",
        text: `Berhasil mengimpor ${items.length} istilah ke kamus global.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "File JSON tidak dapat dibaca atau tidak valid.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Header */}
      <div className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-zh text-xs font-medium tracking-wide text-zinc-400 dark:text-zinc-500">
            Satu Kamus Global · 全局術語庫
          </p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
            Kamus Istilah Global
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Semua istilah aktif otomatis disuntikkan ke AI pada setiap sesi
            Mimbar maupun Meeting Online agar istilah khusus diterjemahkan
            secara konsisten ke{" "}
            <span className="font-zh font-medium text-zinc-900 dark:text-zinc-200">
              繁體中文
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Tambah Istilah
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busyAction === "import"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            {busyAction === "import" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-zinc-400" />
            )}
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJsonFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportJson}
            disabled={terms.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-zinc-400" />
            JSON
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={terms.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-zinc-400" />
            CSV
          </button>

          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            disabled={busyAction === "reset"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
          >
            {busyAction === "reset" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5 text-zinc-400" />
            )}
            Muat Ulang Bawaan
          </button>
        </div>
      </div>

      {/* Status banner */}
      {banner && (
        <div
          className={`mb-5 flex items-center justify-between rounded-2xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              : "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-200"
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="rounded p-1 opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Category Filter Bar */}
      <div className="mb-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari istilah Indonesia, 繁體中文, Pinyin, atau catatan..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pl-10 pr-4 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <BookOpen className="h-4 w-4 text-zinc-400" />
            <span>
              <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                {activeCount}
              </strong>{" "}
              aktif dari{" "}
              <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                {terms.length}
              </strong>{" "}
              istilah
            </span>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const count =
              tab.key === "all"
                ? terms.length
                : terms.filter((t) => t.category === tab.key).length;
            const isSelected = activeCategory === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveCategory(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors tabular-nums cursor-pointer ${
                  isSelected
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                    : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    isSelected
                      ? "bg-white/20 text-white dark:bg-zinc-900/15 dark:text-zinc-950"
                      : "bg-[var(--bg-surface)] text-zinc-500 dark:text-zinc-400"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Glossary Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-zinc-500 dark:text-zinc-400">
            <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-[#c96a22]" />
            <span className="text-sm">Memuat kamus istilah...</span>
          </div>
        ) : filteredTerms.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Tidak ada istilah yang cocok dengan filter saat ini.
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Ubah kata kunci pencarian, pilih kategori lain, atau tambahkan
              istilah baru.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  <th className="w-16 px-4 py-3">Aktif</th>
                  <th className="px-4 py-3">Bahasa Indonesia</th>
                  <th className="px-4 py-3">繁體中文 &amp; Pinyin</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Catatan</th>
                  <th className="w-28 px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredTerms.map((term) => (
                  <tr
                    key={term.id}
                    className={`transition-colors hover:bg-[var(--bg-subtle)]/40 ${
                      term.isActive ? "" : "opacity-50"
                    }`}
                  >
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={term.isActive}
                        aria-label={`Aktifkan istilah ${term.termId}`}
                        onClick={() => void handleToggleActive(term)}
                        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors ${
                          term.isActive
                            ? "bg-[#c96a22]"
                            : "bg-zinc-200 dark:bg-zinc-700"
                        }`}
                      >
                        <span
                          className={`pointer-events-none mt-0.5 inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                            term.isActive ? "translate-x-4.5" : "translate-x-0.5"
                          }`}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-zinc-900 dark:text-zinc-100">
                      {term.termId}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-zh text-[15px] font-medium text-zinc-900 dark:text-zinc-50">
                        {term.termZhTw}
                      </div>
                      {term.pinyin && (
                        <div className="text-xs text-zinc-500 dark:text-zinc-400">
                          {term.pinyin}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <CategoryBadge category={term.category} />
                    </td>
                    <td className="max-w-xs px-4 py-3.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {term.notes || (
                        <span className="text-zinc-300 dark:text-zinc-600">
                          —
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(term)}
                          title="Sunting istilah"
                          aria-label={`Sunting istilah ${term.termId}`}
                          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(term)}
                          disabled={busyAction === term.id}
                          title="Hapus istilah"
                          aria-label={`Hapus istilah ${term.termId}`}
                          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                        >
                          {busyAction === term.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="glossary-modal-title"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2
                id="glossary-modal-title"
                className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
              >
                {editingId ? "Sunting Istilah" : "Tambah Istilah Baru"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTerm} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="term-id"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Istilah Indonesia <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="term-id"
                    type="text"
                    required
                    value={form.termId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, termId: e.target.value }))
                    }
                    placeholder="Contoh: Pandita"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="term-zh"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    繁體中文 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="term-zh"
                    type="text"
                    required
                    value={form.termZhTw}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, termZhTw: e.target.value }))
                    }
                    placeholder="Contoh: 點傳師"
                    className="font-zh mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="term-pinyin"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Pinyin
                  </label>
                  <input
                    id="term-pinyin"
                    type="text"
                    value={form.pinyin}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, pinyin: e.target.value }))
                    }
                    placeholder="Contoh: Diǎnchuánshī"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="term-category"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Kategori
                  </label>
                  <select
                    id="term-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        category: e.target.value as GlossaryCategory,
                      }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                  >
                    {(
                      Object.keys(CATEGORY_META) as GlossaryCategory[]
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label} ({CATEGORY_META[cat].labelZh})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="term-notes"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Catatan Konteks
                </label>
                <textarea
                  id="term-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, notes: e.target.value }))
                  }
                  placeholder="Penjelasan singkat penggunaan istilah agar AI memahami konteksnya..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, isActive: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-zinc-300 accent-[#c96a22]"
                />
                Aktifkan istilah ini dalam prompt AI
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#c96a22] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#b35a17] disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingId ? "Simpan Perubahan" : "Tambah Istilah"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
