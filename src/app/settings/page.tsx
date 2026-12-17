"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mic,
  PlugZap,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  Volume2,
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
  vadRmsThreshold?: number;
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

  const selectedModelInfo = props.models.find((m) => m.id === props.value);
  const supportsAudio = selectedModelInfo?.supportsAudio === true;
  const isNonAudio =
    selectedModelInfo?.supportsAudio === false ||
    props.value.trim() === "meta/llama-3.3-70b-instruct";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <label
            htmlFor={props.id}
            className="block text-xs font-medium text-zinc-700"
          >
            {props.label}
          </label>
          {supportsAudio && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
              <Volume2 className="h-3 w-3" />
              Audio ✓
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={props.onLoadModels}
          disabled={props.loadingModels}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3 w-3 ${props.loadingModels ? "animate-spin text-amber-600" : ""}`}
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
        className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 font-mono text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
      />

      {isNonAudio && (
        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200/90 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          <p className="leading-relaxed">
            Model yang dipilih tidak mendukung input audio langsung. Rekaman
            suara live memerlukan model yang mendukung audio (bertanda{" "}
            <strong className="font-semibold">Audio ✓</strong>). Model ini tetap
            dapat digunakan untuk terjemahan teks dan pembuatan notulensi.
          </p>
        </div>
      )}

      {props.modelsError && (
        <p className="mt-1.5 text-xs text-red-600">{props.modelsError}</p>
      )}

      {props.models.length > 0 && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 tabular-nums">
              Model tersedia dari provider ({filteredModels.length}/
              {props.models.length})
            </span>
            {props.models.length > 10 && (
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Cari model..."
                className="w-44 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none"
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
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-amber-600 focus:outline-none"
          >
            <option value="">-- Pilih model dari daftar provider --</option>
            {filteredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id}
                {m.supportsAudio ? " — Audio ✓" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-zinc-400">Preset:</span>
        {props.presets.map((preset) => {
          const presetInfo = props.models.find((m) => m.id === preset);
          const isSelected = props.value === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => props.onChange(preset)}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
                isSelected
                  ? "bg-amber-600 text-white"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 hover:text-zinc-900"
              }`}
            >
              <span>{preset}</span>
              {presetInfo?.supportsAudio && (
                <span
                  className={`font-sans text-[10px] ${
                    isSelected ? "text-amber-100" : "text-emerald-700"
                  }`}
                >
                  Audio ✓
                </span>
              )}
            </button>
          );
        })}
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
  const [vadRmsThreshold, setVadRmsThreshold] = useState(0.015);

  // Preserve ref so typing API keys never triggers settings reload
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
    setVadRmsThreshold(
      typeof cfg.vadRmsThreshold === "number" &&
        Number.isFinite(cfg.vadRmsThreshold)
        ? cfg.vadRmsThreshold
        : 0.015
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
        vadRmsThreshold,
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
        <div className="flex items-center justify-center rounded-xl border border-zinc-200/80 bg-white py-16 text-zinc-500">
          <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-amber-600" />
          <span className="text-sm">Memuat pengaturan...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-12">
      <div className="mb-8">
        <p className="font-zh text-xs font-medium tracking-wide text-zinc-400">
          Konfigurasi AI &amp; Audio · 系統設定
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
          Pengaturan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600">
          Pilih penyedia AI aktif, atur model &amp; API Key, serta sesuaikan
          sensitivitas deteksi suara (VAD).
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Section 1: Provider AI */}
        <section className="rounded-xl border border-zinc-200/80 bg-white p-6 shadow-xs">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
              <Cpu className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Provider AI
              </h2>
              <p className="text-xs text-zinc-500">
                Pilih penyedia AI aktif untuk transkrip, terjemahan, dan
                notulensi.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {/* Google Gemini Direct */}
            <button
              type="button"
              onClick={() => setAiProvider("gemini")}
              className={`flex flex-col rounded-xl border p-4 text-left transition-all ${
                aiProvider === "gemini"
                  ? "border-amber-600 bg-amber-50/40 ring-1 ring-amber-600/20"
                  : "border-zinc-200/80 bg-white hover:border-zinc-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                  <Sparkles className="h-3.5 w-3.5 text-zinc-500" />
                  Gemini Direct
                </span>
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    aiProvider === "gemini"
                      ? "border-amber-600 bg-amber-600"
                      : "border-zinc-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                Google AI Studio. Latensi rendah, dukungan audio multimodal
                native terbaik untuk ID &amp;{" "}
                <span className="font-zh">繁體中文</span>.
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasGeminiKey ? (
                  <span className="text-emerald-700">
                    ✓ Key tersimpan ({geminiKeyPreview || "aktif"})
                  </span>
                ) : (
                  <span className="text-zinc-400">• Key belum diisi</span>
                )}
              </div>
            </button>

            {/* OpenRouter */}
            <button
              type="button"
              onClick={() => setAiProvider("openrouter")}
              className={`flex flex-col rounded-xl border p-4 text-left transition-all ${
                aiProvider === "openrouter"
                  ? "border-amber-600 bg-amber-50/40 ring-1 ring-amber-600/20"
                  : "border-zinc-200/80 bg-white hover:border-zinc-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                  <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
                  OpenRouter
                </span>
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    aiProvider === "openrouter"
                      ? "border-amber-600 bg-amber-600"
                      : "border-zinc-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                Gateway API terpadu untuk berbagai model audio &amp; teks
                (Gemini, GPT-4o Audio, dll.).
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasOpenrouterKey ? (
                  <span className="text-emerald-700">
                    ✓ Key tersimpan ({openrouterKeyPreview || "aktif"})
                  </span>
                ) : (
                  <span className="text-zinc-400">• Key belum diisi</span>
                )}
              </div>
            </button>

            {/* NVIDIA NIM */}
            <button
              type="button"
              onClick={() => setAiProvider("nvidia")}
              className={`flex flex-col rounded-xl border p-4 text-left transition-all ${
                aiProvider === "nvidia"
                  ? "border-amber-600 bg-amber-50/40 ring-1 ring-amber-600/20"
                  : "border-zinc-200/80 bg-white hover:border-zinc-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
                  <Cpu className="h-3.5 w-3.5 text-zinc-500" />
                  NVIDIA NIM
                </span>
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                    aiProvider === "nvidia"
                      ? "border-amber-600 bg-amber-600"
                      : "border-zinc-300"
                  }`}
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                Endpoint <span className="font-mono">build.nvidia.com</span>{" "}
                untuk model Llama, Qwen, DeepSeek, dan teks/notulensi.
              </p>
              <div className="mt-3 text-[11px] font-medium">
                {hasNvidiaKey ? (
                  <span className="text-emerald-700">
                    ✓ Key tersimpan ({nvidiaKeyPreview || "aktif"})
                  </span>
                ) : (
                  <span className="text-zinc-400">• Key belum diisi</span>
                )}
              </div>
            </button>
          </div>
        </section>

        {/* Section 2: Model & API Key */}
        <section className="rounded-xl border border-zinc-200/80 bg-white p-6 shadow-xs">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
                <KeyRound className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">
                  Model &amp; API Key
                </h2>
                <p className="text-xs text-zinc-500">
                  {aiProvider === "gemini"
                    ? "Konfigurasi Google Gemini API (Direct)"
                    : aiProvider === "openrouter"
                      ? "Konfigurasi OpenRouter"
                      : "Konfigurasi NVIDIA NIM"}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200/80">
              Provider Aktif
            </span>
          </div>

          {aiProvider === "gemini" && (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="gemini-key"
                  className="block text-xs font-medium text-zinc-700"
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
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-3.5 pr-10 font-mono text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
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
          )}

          {aiProvider === "openrouter" && (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="openrouter-key"
                  className="block text-xs font-medium text-zinc-700"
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
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-3.5 pr-10 font-mono text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOpenrouterKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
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
                label="Model OpenRouter"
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
          )}

          {aiProvider === "nvidia" && (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="nvidia-key"
                  className="block text-xs font-medium text-zinc-700"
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
                    className="w-full rounded-lg border border-zinc-200 bg-white py-2 pl-3.5 pr-10 font-mono text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNvidiaKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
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
          )}
        </section>

        {/* Section 3: Pengaturan Audio & VAD */}
        <section className="rounded-xl border border-zinc-200/80 bg-white p-6 shadow-xs">
          <div className="mb-5 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
              <Sliders className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900">
                Pengaturan Audio &amp; VAD
              </h2>
              <p className="text-xs text-zinc-500">
                Sesuaikan ambang suara mikrofon dan durasi pemotongan segmen
                otomatis.
              </p>
            </div>
          </div>

          <div className="space-y-6">
            {/* VAD Threshold Slider */}
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="vad-rms-threshold"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800"
                >
                  <Mic className="h-3.5 w-3.5 text-zinc-400" />
                  Sensitivitas Mikrofon / Ambang Suara (VAD Threshold)
                </label>
                <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-medium text-zinc-800 ring-1 ring-zinc-200/80 tabular-nums">
                  {vadRmsThreshold.toFixed(3)}
                </span>
              </div>
              <input
                id="vad-rms-threshold"
                type="range"
                min={0.004}
                max={0.08}
                step={0.002}
                value={vadRmsThreshold}
                onChange={(e) => setVadRmsThreshold(Number(e.target.value))}
                className="mt-3 w-full accent-amber-600"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-zinc-500">
                <span>Sangat Peka (0.004)</span>
                <span>Default (0.015)</span>
                <span>Ruangan Ramai (0.080)</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                Turunkan nilai jika suara pembicara lembut di ruangan tenang;
                naikkan bila aula bergema atau banyak kebisingan latar.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="vad-silence"
                    className="text-xs font-medium text-zinc-700"
                  >
                    Jeda Hening (ms)
                  </label>
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-medium text-zinc-800 tabular-nums">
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
                  className="mt-3 w-full accent-amber-600"
                />
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
                  Default: <strong className="text-zinc-700">900 ms</strong>.
                  Semakin kecil, teks muncul lebih cepat setelah pembicara
                  berhenti; naikkan ke 1100–1300 ms untuk ceramah pelan di
                  mimbar.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="vad-max-chunk"
                    className="text-xs font-medium text-zinc-700"
                  >
                    Maks Durasi Segmen (ms)
                  </label>
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-medium text-zinc-800 tabular-nums">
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
                  className="mt-3 w-full accent-amber-600"
                />
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
                  Default: <strong className="text-zinc-700">7000 ms</strong> (7
                  detik). Jika pembicara berbicara terus-menerus tanpa jeda,
                  audio otomatis dipotong dan dikirim setiap durasi ini.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Feedback Banners */}
        {saveNotice && (
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              saveNotice.type === "success"
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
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
                ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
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
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200/80 bg-white px-4 py-2 text-sm font-medium text-zinc-700 shadow-xs transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-60"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
            ) : (
              <PlugZap className="h-4 w-4 text-zinc-400" />
            )}
            Test Koneksi AI
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-amber-700 disabled:opacity-60"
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
