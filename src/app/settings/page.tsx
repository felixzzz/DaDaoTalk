"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  XCircle,
} from "lucide-react";

type AIProviderType = "gemini" | "openrouter" | "nvidia";

interface PublicAppConfig {
  aiProvider: AIProviderType;
  geminiModel: string;
  openrouterModel: string;
  nvidiaModel: string;
  hasGeminiKey: boolean;
  hasOpenrouterKey: boolean;
  hasNvidiaKey: boolean;
  geminiKeyPreview: string;
  openrouterKeyPreview: string;
  nvidiaKeyPreview: string;
  vadSilenceMs: number;
  vadMaxChunkMs: number;
}

interface ProviderModelInfo {
  id: string;
  name: string;
  supportsAudio?: boolean;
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

const NVIDIA_PRESETS = [
  "meta/llama-3.3-70b-instruct",
  "qwen/qwen2.5-72b-instruct",
  "deepseek-ai/deepseek-r1",
];

function ModelSelectorField(props: {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  presets: string[];
  models: ProviderModelInfo[];
  loadingModels: boolean;
  modelsError: string | null;
  onLoadModels: () => void;
}) {
  const [filter, setFilter] = useState("");
  const filteredModels = props.models.filter((m) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={props.id}
          className="block text-xs font-semibold text-stone-700"
        >
          {props.label}
        </label>
        <button
          type="button"
          onClick={props.onLoadModels}
          disabled={props.loadingModels}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3 w-3 ${props.loadingModels ? "animate-spin text-amber-700" : ""}`}
          />
          {props.loadingModels ? "Memuat model..." : "Muat dari Provider"}
        </button>
      </div>

      <input
        id={props.id}
        type="text"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
      />

      {props.modelsError && (
        <p className="mt-1.5 text-xs text-red-600">{props.modelsError}</p>
      )}

      {props.models.length > 0 && (
        <div className="mt-2.5 space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-stone-600">
              Model tersedia dari provider ({filteredModels.length}/
              {props.models.length})
            </span>
            {props.models.length > 10 && (
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Cari model..."
                className="w-44 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs text-stone-800 focus:border-amber-600 focus:outline-none"
              />
            )}
          </div>
          <select
            value={
              filteredModels.some((m) => m.id === props.value)
                ? props.value
                : ""
            }
            onChange={(e) => {
              if (e.target.value) props.onChange(e.target.value);
            }}
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 focus:border-amber-600 focus:outline-none"
          >
            <option value="">-- Pilih model dari daftar provider --</option>
            {filteredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
                {m.supportsAudio ? " [Audio]" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-stone-500">Preset:</span>
        {props.presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => props.onChange(preset)}
            className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
              props.value === preset
                ? "bg-amber-700 text-white"
                : "bg-stone-100 text-stone-700 hover:bg-stone-200"
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
    </div>
  );
}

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
  const [nvidiaApiKey, setNvidiaApiKey] = useState("");
  const [nvidiaModel, setNvidiaModel] = useState(
    "meta/llama-3.3-70b-instruct"
  );
  const [vadSilenceMs, setVadSilenceMs] = useState(900);
  const [vadMaxChunkMs, setVadMaxChunkMs] = useState(7000);

  const apiKeysRef = useRef({
    gemini: "",
    openrouter: "",
    nvidia: "",
  });
  apiKeysRef.current = {
    gemini: geminiApiKey,
    openrouter: openrouterApiKey,
    nvidia: nvidiaApiKey,
  };

  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [hasOpenrouterKey, setHasOpenrouterKey] = useState(false);
  const [hasNvidiaKey, setHasNvidiaKey] = useState(false);
  const [geminiKeyPreview, setGeminiKeyPreview] = useState("");
  const [openrouterKeyPreview, setOpenrouterKeyPreview] = useState("");
  const [nvidiaKeyPreview, setNvidiaKeyPreview] = useState("");

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenrouterKey, setShowOpenrouterKey] = useState(false);
  const [showNvidiaKey, setShowNvidiaKey] = useState(false);

  const [modelsByProvider, setModelsByProvider] = useState<
    Record<AIProviderType, ProviderModelInfo[]>
  >({
    gemini: [],
    openrouter: [],
    nvidia: [],
  });
  const [loadingModels, setLoadingModels] = useState<
    Record<AIProviderType, boolean>
  >({
    gemini: false,
    openrouter: false,
    nvidia: false,
  });
  const [modelsError, setModelsError] = useState<
    Record<AIProviderType, string | null>
  >({
    gemini: null,
    openrouter: null,
    nvidia: null,
  });

  const [saveNotice, setSaveNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const applyConfig = useCallback((cfg: PublicAppConfig) => {
    setAiProvider(
      cfg.aiProvider === "openrouter"
        ? "openrouter"
        : cfg.aiProvider === "nvidia"
          ? "nvidia"
          : "gemini"
    );
    setGeminiModel(cfg.geminiModel || "gemini-2.5-flash");
    setOpenrouterModel(cfg.openrouterModel || "google/gemini-2.5-flash");
    setNvidiaModel(cfg.nvidiaModel || "meta/llama-3.3-70b-instruct");
    setHasGeminiKey(Boolean(cfg.hasGeminiKey));
    setHasOpenrouterKey(Boolean(cfg.hasOpenrouterKey));
    setHasNvidiaKey(Boolean(cfg.hasNvidiaKey));
    setGeminiKeyPreview(cfg.geminiKeyPreview || "");
    setOpenrouterKeyPreview(cfg.openrouterKeyPreview || "");
    setNvidiaKeyPreview(cfg.nvidiaKeyPreview || "");
    setVadSilenceMs(
      typeof cfg.vadSilenceMs === "number" ? cfg.vadSilenceMs : 900
    );
    setVadMaxChunkMs(
      typeof cfg.vadMaxChunkMs === "number" ? cfg.vadMaxChunkMs : 7000
    );
  }, []);

  const fetchModelsForProvider = useCallback(
    async (
      provider: AIProviderType,
      options?: { silent?: boolean; overrideKey?: string }
    ) => {
      setLoadingModels((prev) => ({ ...prev, [provider]: true }));
      if (!options?.silent) {
        setModelsError((prev) => ({ ...prev, [provider]: null }));
      }

      try {
        const keyOverride =
          options?.overrideKey !== undefined
            ? options.overrideKey.trim()
            : apiKeysRef.current[provider].trim();

        const res = await fetch("/api/settings/models", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider,
            ...(keyOverride ? { apiKey: keyOverride } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data?.models)) {
          if (!options?.silent) {
            setModelsError((prev) => ({
              ...prev,
              [provider]: data?.error || "Gagal memuat daftar model.",
            }));
          }
          return;
        }
        setModelsByProvider((prev) => ({
          ...prev,
          [provider]: data.models,
        }));
        setModelsError((prev) => ({ ...prev, [provider]: null }));
      } catch {
        if (!options?.silent) {
          setModelsError((prev) => ({
            ...prev,
            [provider]: "Kesalahan jaringan saat memuat daftar model.",
          }));
        }
      } finally {
        setLoadingModels((prev) => ({ ...prev, [provider]: false }));
      }
    },
    []
  );

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat pengaturan.");
      const data: PublicAppConfig = await res.json();
      applyConfig(data);

      // Auto-load model lists silently for configured providers (and OpenRouter public list)
      if (data.hasGeminiKey) {
        void fetchModelsForProvider("gemini", { silent: true });
      }
      void fetchModelsForProvider("openrouter", { silent: true });
      if (data.hasNvidiaKey) {
        void fetchModelsForProvider("nvidia", { silent: true });
      }
    } catch {
      setSaveNotice({
        type: "error",
        text: "Gagal memuat pengaturan dari server.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyConfig, fetchModelsForProvider]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);

    const savedGeminiKey = Boolean(geminiApiKey.trim());
    const savedOpenrouterKey = Boolean(openrouterApiKey.trim());
    const savedNvidiaKey = Boolean(nvidiaApiKey.trim());

    try {
      const payload: Record<string, unknown> = {
        aiProvider,
        geminiModel: geminiModel.trim() || "gemini-2.5-flash",
        openrouterModel: openrouterModel.trim() || "google/gemini-2.5-flash",
        nvidiaModel: nvidiaModel.trim() || "meta/llama-3.3-70b-instruct",
        vadSilenceMs,
        vadMaxChunkMs,
      };
      if (savedGeminiKey) {
        payload.geminiApiKey = geminiApiKey.trim();
      }
      if (savedOpenrouterKey) {
        payload.openrouterApiKey = openrouterApiKey.trim();
      }
      if (savedNvidiaKey) {
        payload.nvidiaApiKey = nvidiaApiKey.trim();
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
      setNvidiaApiKey("");
      setSaveNotice({
        type: "success",
        text: "Pengaturan berhasil disimpan.",
      });

      if (savedGeminiKey) {
        void fetchModelsForProvider("gemini", {
          silent: true,
          overrideKey: "",
        });
      }
      if (savedOpenrouterKey) {
        void fetchModelsForProvider("openrouter", {
          silent: true,
          overrideKey: "",
        });
      }
      if (savedNvidiaKey) {
        void fetchModelsForProvider("nvidia", {
          silent: true,
          overrideKey: "",
        });
      }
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
    const activeModelForProvider =
      aiProvider === "openrouter"
        ? openrouterModel
        : aiProvider === "nvidia"
          ? nvidiaModel
          : geminiModel;

    try {
      const payload: Record<string, unknown> = {
        action: "test",
        aiProvider,
        geminiModel: geminiModel.trim() || "gemini-2.5-flash",
        openrouterModel: openrouterModel.trim() || "google/gemini-2.5-flash",
        nvidiaModel: nvidiaModel.trim() || "meta/llama-3.3-70b-instruct",
      };
      if (geminiApiKey.trim()) {
        payload.geminiApiKey = geminiApiKey.trim();
      }
      if (openrouterApiKey.trim()) {
        payload.openrouterApiKey = openrouterApiKey.trim();
      }
      if (nvidiaApiKey.trim()) {
        payload.nvidiaApiKey = nvidiaApiKey.trim();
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
          model: activeModelForProvider,
          message: data?.error || "Gagal menguji koneksi AI.",
        });
        return;
      }

      setTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || aiProvider,
        model: data.model || activeModelForProvider,
        message:
          data.message ||
          (data.ok ? "Koneksi AI berhasil." : "Koneksi AI gagal."),
      });
    } catch {
      setTestResult({
        ok: false,
        provider: aiProvider,
        model: activeModelForProvider,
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
          Pilih penyedia AI aktif (Google Gemini Direct, OpenRouter, atau NVIDIA
          NIM), muat daftar model dari provider, atur API Key, serta sesuaikan
          parameter deteksi suara (VAD).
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

          <div className="grid gap-4 sm:grid-cols-3">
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

            {/* NVIDIA NIM */}
            <button
              type="button"
              onClick={() => setAiProvider("nvidia")}
              className={`flex flex-col rounded-xl border-2 p-4 text-left transition-all ${
                aiProvider === "nvidia"
                  ? "border-amber-600 bg-amber-50/50 shadow-xs"
                  : "border-stone-200 bg-white hover:border-stone-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Cpu className="h-4 w-4 text-emerald-700" />
                  NVIDIA NIM
                </span>
                <span
                  className={`h-4 w-4 rounded-full border-2 ${
                    aiProvider === "nvidia"
                      ? "border-amber-600 bg-amber-600 ring-2 ring-amber-200"
                      : "border-stone-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-stone-600">
                Endpoint NVIDIA NIM (<span className="font-mono">build.nvidia.com</span>)
                untuk model Llama, Qwen, DeepSeek, dan model teks/notulensi.
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasNvidiaKey ? (
                  <span className="text-emerald-700">
                    ✓ API Key tersimpan ({nvidiaKeyPreview || "terkonfigurasi"})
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

            <ModelSelectorField
              id="gemini-model"
              label="Model Gemini"
              value={geminiModel}
              onChange={setGeminiModel}
              placeholder="gemini-2.5-flash"
              presets={GEMINI_PRESETS}
              models={modelsByProvider.gemini}
              loadingModels={loadingModels.gemini}
              modelsError={modelsError.gemini}
              onLoadModels={() => void fetchModelsForProvider("gemini")}
            />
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

            <ModelSelectorField
              id="openrouter-model"
              label="Model OpenRouter (Audio-Capable)"
              value={openrouterModel}
              onChange={setOpenrouterModel}
              placeholder="google/gemini-2.5-flash"
              presets={OPENROUTER_PRESETS}
              models={modelsByProvider.openrouter}
              loadingModels={loadingModels.openrouter}
              modelsError={modelsError.openrouter}
              onLoadModels={() => void fetchModelsForProvider("openrouter")}
            />
          </div>
        </section>

        {/* NVIDIA NIM Config */}
        <section
          className={`rounded-2xl border bg-white p-6 shadow-xs transition-opacity ${
            aiProvider === "nvidia"
              ? "border-amber-300/90"
              : "border-stone-200 opacity-85"
          }`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900">
              Konfigurasi NVIDIA NIM
            </h2>
            {aiProvider === "nvidia" && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Aktif
              </span>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="nvidia-key"
                className="block text-xs font-semibold text-stone-700"
              >
                NVIDIA API Key
              </label>
              <div className="relative mt-1.5">
                <input
                  id="nvidia-key"
                  type={showNvidiaKey ? "text" : "password"}
                  autoComplete="off"
                  value={nvidiaApiKey}
                  onChange={(e) => setNvidiaApiKey(e.target.value)}
                  placeholder={
                    hasNvidiaKey
                      ? `Tersimpan: ${nvidiaKeyPreview || "••••••••"} (kosongkan jika tidak ingin mengubah)`
                      : "nvapi-..."
                  }
                  className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-3.5 pr-11 font-mono text-sm text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowNvidiaKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                  aria-label="Tampilkan atau sembunyikan NVIDIA API Key"
                >
                  {showNvidiaKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <ModelSelectorField
              id="nvidia-model"
              label="Model NVIDIA NIM"
              value={nvidiaModel}
              onChange={setNvidiaModel}
              placeholder="meta/llama-3.3-70b-instruct"
              presets={NVIDIA_PRESETS}
              models={modelsByProvider.nvidia}
              loadingModels={loadingModels.nvidia}
              modelsError={modelsError.nvidia}
              onLoadModels={() => void fetchModelsForProvider("nvidia")}
            />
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
