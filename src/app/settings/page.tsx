"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  Save,
  Sliders,
  Sparkles,
  XCircle,
} from "lucide-react";

type AIProviderType = "gemini" | "openrouter";

interface PublicAppConfig {
  aiProvider: AIProviderType;
  geminiModel: string;
  openrouterModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  geminiKeyPreview: string;
  openrouterKeyPreview: string;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
}

interface TestResult {
  ok: boolean;
  provider: string;
  model: string;
  message: string;
}

const GEMINI_PRESETS = [
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.0-flash",
];

const OPENROUTER_PRESETS = [
  "google/gemini-2.5-flash",
  "google/gemini-2.0-flash-001",
  "openai/gpt-4o-audio-preview",
];

export default function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [aiProvider, setAiProvider] = useState<AIProviderType>("gemini");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [openrouterApiKey, setOpenrouterApiKey] = useState("");
  const [openrouterModel, setOpenrouterModel] = useState(
    "google/gemini-2.5-flash"
  );
  const [vadSilenceMs, setVadSilenceMs] = useState(900);
  const [vadMaxChunkMs, setVadMaxChunkMs] = useState(7000);

  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [hasOpenrouterKey, setHasOpenrouterKey] = useState(false);
  const [geminiKeyPreview, setGeminiKeyPreview] = useState("");
  const [openrouterKeyPreview, setOpenrouterKeyPreview] = useState("");

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenrouterKey, setShowOpenrouterKey] = useState(false);

  const [saveNotice, setSaveNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const applyConfig = useCallback((cfg: PublicAppConfig) => {
    setAiProvider(cfg.aiProvider === "openrouter" ? "openrouter" : "gemini");
    setGeminiModel(cfg.geminiModel || "gemini-2.5-flash");
    setOpenrouterModel(cfg.openrouterModel || "google/gemini-2.5-flash");
    setHasGeminiKey(Boolean(cfg.hasGeminiKey));
    setHasOpenrouterKey(Boolean(cfg.hasOpenrouterKey));
    setGeminiKeyPreview(cfg.geminiKeyPreview || "");
    setOpenrouterKeyPreview(cfg.openrouterKeyPreview || "");
    setVadSilenceMs(
      typeof cfg.vadSilenceMs === "number" ? cfg.vadSilenceMs : 900
    );
    setVadMaxChunkMs(
      typeof cfg.vadMaxChunkMs === "number" ? cfg.vadMaxChunkMs : 7000
    );
  }, []);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat pengaturan.");
      const data: PublicAppConfig = await res.json();
      applyConfig(data);
    } catch {
      setSaveNotice({
        type: "error",
        text: "Gagal memuat pengaturan dari server.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyConfig]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);

    try {
      const payload: Record<string, unknown> = {
        aiProvider,
        geminiModel: geminiModel.trim() || "gemini-2.5-flash",
        openrouterModel: openrouterModel.trim() || "google/gemini-2.5-flash",
        vadSilenceMs,
        vadMaxChunkMs,
      };
      if (geminiApiKey.trim()) {
        payload.geminiApiKey = geminiApiKey.trim();
      }
      if (openrouterApiKey.trim()) {
        payload.openrouterApiKey = openrouterApiKey.trim();
      }

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveNotice({
          type: "error",
          text: data?.error || "Gagal menyimpan pengaturan.",
        });
        return;
      }

      applyConfig(data as PublicAppConfig);
      setGeminiApiKey("");
      setOpenrouterApiKey("");
      setSaveNotice({
        type: "success",
        text: "Pengaturan berhasil disimpan.",
      });
    } catch {
      setSaveNotice({
        type: "error",
        text: "Terjadi kesalahan jaringan saat menyimpan pengaturan.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = {
        action: "test",
        aiProvider,
        geminiModel: geminiModel.trim() || "gemini-2.5-flash",
        openrouterModel: openrouterModel.trim() || "google/gemini-2.5-flash",
      };
      if (geminiApiKey.trim()) {
        payload.geminiApiKey = geminiApiKey.trim();
      }
      if (openrouterApiKey.trim()) {
        payload.openrouterApiKey = openrouterApiKey.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && typeof data?.ok !== "boolean") {
        setTestResult({
          ok: false,
          provider: aiProvider,
          model: aiProvider === "openrouter" ? openrouterModel : geminiModel,
          message: data?.error || "Gagal menguji koneksi AI.",
        });
        return;
      }

      setTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || aiProvider,
        model:
          data.model ||
          (aiProvider === "openrouter" ? openrouterModel : geminiModel),
        message:
          data.message ||
          (data.ok ? "Koneksi AI berhasil." : "Koneksi AI gagal."),
      });
    } catch {
      setTestResult({
        ok: false,
        provider: aiProvider,
        model: aiProvider === "openrouter" ? openrouterModel : geminiModel,
        message: "Kesalahan jaringan saat menguji koneksi ke server.",
      });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="flex items-center justify-center rounded-2xl border border-stone-200 bg-white py-16 text-stone-500">
          <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-amber-600" />
          <span className="text-sm">Memuat pengaturan...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-8">
        <p className="font-zh text-xs font-semibold uppercase tracking-widest text-amber-700">
          Konfigurasi AI &amp; Audio · 系統設定
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
          Pengaturan
        </h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Pilih penyedia AI aktif (Google Gemini Direct atau OpenRouter), atur
          API Key &amp; model, serta sesuaikan parameter deteksi suara (VAD).
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Provider Selection Cards */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <Cpu className="h-5 w-5 text-amber-700" />
            <h2 className="text-base font-bold text-stone-900">
              Penyedia AI Aktif
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* Google Gemini Direct */}
            <button
              type="button"
              onClick={() => setAiProvider("gemini")}
              className={`flex flex-col rounded-xl border-2 p-4 text-left transition-all ${
                aiProvider === "gemini"
                  ? "border-amber-600 bg-amber-50/50 shadow-xs"
                  : "border-stone-200 bg-white hover:border-stone-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  Google Gemini API (Direct)
                </span>
                <span
                  className={`h-4 w-4 rounded-full border-2 ${
                    aiProvider === "gemini"
                      ? "border-amber-600 bg-amber-600 ring-2 ring-amber-200"
                      : "border-stone-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-stone-600">
                Koneksi langsung ke Google AI Studio. Latensi rendah, dukungan
                audio multimodal native terbaik untuk Bahasa Indonesia &amp;{" "}
                <span className="font-zh">繁體中文</span>.
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasGeminiKey ? (
                  <span className="text-emerald-700">
                    ✓ API Key tersimpan ({geminiKeyPreview || "terkonfigurasi"})
                  </span>
                ) : (
                  <span className="text-amber-700">
                    • API Key belum diisi
                  </span>
                )}
              </div>
            </button>

            {/* OpenRouter */}
            <button
              type="button"
              onClick={() => setAiProvider("openrouter")}
              className={`flex flex-col rounded-xl border-2 p-4 text-left transition-all ${
                aiProvider === "openrouter"
                  ? "border-amber-600 bg-amber-50/50 shadow-xs"
                  : "border-stone-200 bg-white hover:border-stone-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <KeyRound className="h-4 w-4 text-stone-700" />
                  OpenRouter
                </span>
                <span
                  className={`h-4 w-4 rounded-full border-2 ${
                    aiProvider === "openrouter"
                      ? "border-amber-600 bg-amber-600 ring-2 ring-amber-200"
                      : "border-stone-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-stone-600">
                Satu gateway API untuk berbagai model audio &amp; teks (Gemini
                via OpenRouter, GPT-4o Audio, dll.) dengan penagihan terpusat.
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasOpenrouterKey ? (
                  <span className="text-emerald-700">
                    ✓ API Key tersimpan (
                    {openrouterKeyPreview || "terkonfigurasi"})
                  </span>
                ) : (
                  <span className="text-amber-700">
                    • API Key belum diisi
                  </span>
                )}
              </div>
            </button>
          </div>
        </section>

        {/* Google Gemini Config */}
        <section
          className={`rounded-2xl border bg-white p-6 shadow-xs transition-opacity ${
            aiProvider === "gemini"
              ? "border-amber-300/90"
              : "border-stone-200 opacity-85"
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">
              Konfigurasi Google Gemini API (Direct)
            </h2>
            {aiProvider === "gemini" && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Aktif
              </span>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="gemini-key"
                className="block text-xs font-semibold text-stone-700"
              >
                Gemini API Key
              </label>
              <div className="relative mt-1.5">
                <input
                  id="gemini-key"
                  type={showGeminiKey ? "text" : "password"}
                  autoComplete="off"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder={
                    hasGeminiKey
                      ? `Tersimpan: ${geminiKeyPreview || "••••••••"} (kosongkan jika tidak ingin mengubah)`
                      : "AIzaSy..."
                  }
                  className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 font-mono text-sm text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  aria-label="Tampilkan atau sembunyikan Gemini API Key"
                >
                  {showGeminiKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="gemini-model"
                className="block text-xs font-semibold text-stone-700"
              >
                Model Gemini
              </label>
              <input
                id="gemini-model"
                type="text"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                placeholder="gemini-2.5-flash"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Preset:</span>
                {GEMINI_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGeminiModel(preset)}
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      geminiModel === preset
                        ? "bg-amber-700 text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* OpenRouter Config */}
        <section
          className={`rounded-2xl border bg-white p-6 shadow-xs transition-opacity ${
            aiProvider === "openrouter"
              ? "border-amber-300/90"
              : "border-stone-200 opacity-85"
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">
              Konfigurasi OpenRouter
            </h2>
            {aiProvider === "openrouter" && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Aktif
              </span>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="openrouter-key"
                className="block text-xs font-semibold text-stone-700"
              >
                OpenRouter API Key
              </label>
              <div className="relative mt-1.5">
                <input
                  id="openrouter-key"
                  type={showOpenrouterKey ? "text" : "password"}
                  autoComplete="off"
                  value={openrouterApiKey}
                  onChange={(e) => setOpenrouterApiKey(e.target.value)}
                  placeholder={
                    hasOpenrouterKey
                      ? `Tersimpan: ${openrouterKeyPreview || "••••••••"} (kosongkan jika tidak ingin mengubah)`
                      : "sk-or-v1-..."
                  }
                  className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 font-mono text-sm text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowOpenrouterKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  aria-label="Tampilkan atau sembunyikan OpenRouter API Key"
                >
                  {showOpenrouterKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="openrouter-model"
                className="block text-xs font-semibold text-stone-700"
              >
                Model OpenRouter (Audio-Capable)
              </label>
              <input
                id="openrouter-model"
                type="text"
                value={openrouterModel}
                onChange={(e) => setOpenrouterModel(e.target.value)}
                placeholder="google/gemini-2.5-flash"
                className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-stone-500">Preset:</span>
                {OPENROUTER_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setOpenrouterModel(preset)}
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      openrouterModel === preset
                        ? "bg-amber-700 text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* VAD Tuning */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2">
            <Sliders className="h-5 w-5 text-amber-700" />
            <h2 className="text-base font-bold text-stone-900">
              Deteksi Suara Otomatis (VAD)
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vad-silence"
                  className="text-xs font-semibold text-stone-700"
                >
                  Jeda Hening (ms)
                </label>
                <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-semibold text-stone-800">
                  {vadSilenceMs} ms
                </span>
              </div>
              <input
                id="vad-silence"
                type="range"
                min={300}
                max={2500}
                step={100}
                value={vadSilenceMs}
                onChange={(e) => setVadSilenceMs(Number(e.target.value))}
                className="mt-3 w-full accent-amber-700"
              />
              <p className="mt-1.5 text-xs text-stone-500">
                Default: <strong>900 ms</strong>. Semakin kecil, teks muncul
                lebih cepat setelah pembicara berhenti; naikkan ke 1100–1300 ms
                untuk ceramah pelan di mimbar.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="vad-max-chunk"
                  className="text-xs font-semibold text-stone-700"
                >
                  Maks Durasi Segmen (ms)
                </label>
                <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-xs font-semibold text-stone-800">
                  {vadMaxChunkMs} ms
                </span>
              </div>
              <input
                id="vad-max-chunk"
                type="range"
                min={3000}
                max={15000}
                step={500}
                value={vadMaxChunkMs}
                onChange={(e) => setVadMaxChunkMs(Number(e.target.value))}
                className="mt-3 w-full accent-amber-700"
              />
              <p className="mt-1.5 text-xs text-stone-500">
                Default: <strong>7000 ms</strong> (7 detik). Jika pembicara
                berbicara terus-menerus tanpa jeda, audio otomatis dipotong dan
                dikirim setiap durasi ini.
              </p>
            </div>
          </div>
        </section>

        {/* Feedback Banners */}
        {saveNotice && (
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              saveNotice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {saveNotice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{saveNotice.text}</span>
          </div>
        )}

        {testResult && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              testResult.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              )}
              <div>
                <p className="font-semibold">
                  {testResult.ok
                    ? "Test Koneksi AI Berhasil"
                    : "Test Koneksi AI Gagal"}
                </p>
                <p className="mt-0.5 text-xs opacity-90">
                  Provider:{" "}
                  <span className="font-mono font-semibold">
                    {testResult.provider}
                  </span>{" "}
                  · Model:{" "}
                  <span className="font-mono font-semibold">
                    {testResult.model}
                  </span>
                </p>
                <p className="mt-1 text-xs">{testResult.message}</p>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || saving}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 shadow-xs transition-colors hover:bg-stone-50 disabled:opacity-60"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-700" />
            ) : (
              <PlugZap className="h-4 w-4 text-amber-700" />
            )}
            Test Koneksi AI
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-amber-800 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Simpan Pengaturan
          </button>
        </div>
      </form>
    </main>
  );
}
