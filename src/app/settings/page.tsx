"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Loader2,
  Mic,
  Moon,
  PlugZap,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  XCircle,
  Zap,
} from "lucide-react";
import {
  ELEVENLABS_REALTIME_MODELS,
  type ElevenLabsRealtimeModel,
} from "@/lib/stt/elevenlabs-realtime";
import {
  DEFAULT_GEMINI_LIVE_MODEL,
  GEMINI_LIVE_MODELS,
} from "@/lib/stt/gemini-live";
import {
  formatSttSummary,
  formatTranslationSummary,
} from "@/lib/settings-display";

type AIProviderType = "gemini" | "openrouter" | "nvidia";
type SttProviderType =
  | "ai_provider"
  | "elevenlabs"
  | "elevenlabs_wss"
  | "google_chirp_http"
  | "google_chirp_grpc"
  | "groq_whisper"
  | "gemini_live";
type SttFamilyType =
  | "gemini_live"
  | "groq_whisper"
  | "elevenlabs"
  | "google_chirp"
  | "ai_provider";
type SettingsTab = "ai" | "stt" | "audio";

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
  sttProvider: SttProviderType;
  elevenlabsModel: string;
  elevenlabsRealtimeModel: ElevenLabsRealtimeModel;
  elevenlabsUseKeyterms: boolean;
  hasElevenlabsKey: boolean;
  elevenlabsKeyPreview: string;
  googleCloudProjectId: string;
  googleCloudLocation: string;
  googleCloudModel: string;
  hasGoogleCredentials: boolean;
  googleCredentialsPreview: string;
  googleChirpGrpcProxyUrl: string;
  googleChirpUsePhraseSet: boolean;
  groqModel: string;
  hasGroqKey: boolean;
  groqKeyPreview: string;
  geminiLiveModel: string;
  sttAutoSleepEnabled: boolean;
  sttAutoSleepSecs: number;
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
  proxyOk?: boolean;
  proxyMessage?: string;
  availableModels?: string[];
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

const ELEVENLABS_STT_PRESETS = ["scribe_v3", "scribe_v2"];
const GROQ_WHISPER_PRESETS = ["whisper-large-v3-turbo", "whisper-large-v3"];
const GOOGLE_CHIRP_PRESETS = ["chirp_2", "chirp_3"];
const GOOGLE_LOCATION_PRESETS = [
  "asia-southeast1",
  "us-central1",
  "us",
  "eu",
];
const AUTO_SLEEP_OPTIONS = [5, 8, 12, 20];

const DEFAULT_VAD_RMS_THRESHOLD = 0.015;
const DEFAULT_VAD_SILENCE_MS = 900;
const DEFAULT_VAD_MAX_CHUNK_MS = 7000;

function getSttFamily(sttProvider: SttProviderType): SttFamilyType {
  if (sttProvider === "gemini_live") {
    return "gemini_live";
  }
  if (sttProvider === "elevenlabs" || sttProvider === "elevenlabs_wss") {
    return "elevenlabs";
  }
  if (
    sttProvider === "google_chirp_http" ||
    sttProvider === "google_chirp_grpc"
  ) {
    return "google_chirp";
  }
  if (sttProvider === "groq_whisper") {
    return "groq_whisper";
  }
  return "ai_provider";
}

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
  hasExternalStt?: boolean;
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
            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            {props.label}
          </label>
          {supportsAudio && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300">
              <Volume2 className="h-3 w-3" />
              Audio ✓
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={props.onLoadModels}
          disabled={props.loadingModels}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw
            className={`h-3 w-3 ${props.loadingModels ? "animate-spin text-[#c96a22]" : ""}`}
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
        className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
      />

      {isNonAudio && !props.hasExternalStt && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c96a22] dark:text-[#e08238]" />
          <p className="leading-relaxed">
            Model yang dipilih tidak mendukung input audio langsung. Rekaman
            suara live memerlukan model yang mendukung audio (bertanda{" "}
            <strong className="font-semibold">Audio ✓</strong>). Model ini tetap
            dapat digunakan untuk terjemahan teks dan pembuatan notulensi.
          </p>
        </div>
      )}

      {isNonAudio && props.hasExternalStt && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <p className="leading-relaxed">
            Suara live tetap berjalan karena identifikasi kata-kata ditangani
            oleh Speech-to-Text eksternal (Gemini Live / Groq Whisper /
            ElevenLabs / Google Chirp), sedangkan model ini menerjemahkan hasil
            transkrip dan menyusun notulensi.
          </p>
        </div>
      )}

      {props.modelsError && (
        <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
          {props.modelsError}
        </p>
      )}

      {props.models.length > 0 && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
              Model tersedia dari provider ({filteredModels.length}/
              {props.models.length})
            </span>
            {props.models.length > 10 && (
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Cari model..."
                className="w-44 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
            className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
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
        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
          Preset:
        </span>
        {props.presets.map((preset) => {
          const presetInfo = props.models.find((m) => m.id === preset);
          const isSelected = props.value === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => props.onChange(preset)}
              className={`font-mono-code inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                isSelected
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                  : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <span>{preset}</span>
              {presetInfo?.supportsAudio && (
                <span
                  className={`font-sans text-[10px] ${
                    isSelected
                      ? "text-emerald-300 dark:text-emerald-700"
                      : "text-emerald-600 dark:text-emerald-400"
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
  const [activeTab, setActiveTab] = useState<SettingsTab>("ai");
  const [savedConfig, setSavedConfig] = useState<PublicAppConfig | null>(null);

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
  const [sttProvider, setSttProvider] = useState<SttProviderType>("elevenlabs");
  const [elevenlabsApiKey, setElevenlabsApiKey] = useState("");
  const [elevenlabsModel, setElevenlabsModel] = useState("scribe_v3");
  const [elevenlabsRealtimeModel, setElevenlabsRealtimeModel] =
    useState<ElevenLabsRealtimeModel>("scribe_v3_live");
  const [elevenlabsUseKeyterms, setElevenlabsUseKeyterms] = useState(false);

  const [googleCloudProjectId, setGoogleCloudProjectId] = useState("");
  const [googleCloudLocation, setGoogleCloudLocation] =
    useState("asia-southeast1");
  const [googleCloudModel, setGoogleCloudModel] = useState("chirp_2");
  const [googleCloudCredentialsJson, setGoogleCloudCredentialsJson] =
    useState("");
  const [googleChirpGrpcProxyUrl, setGoogleChirpGrpcProxyUrl] =
    useState("ws://localhost:3001");
  const [googleChirpUsePhraseSet, setGoogleChirpUsePhraseSet] = useState(true);
  const [groqApiKey, setGroqApiKey] = useState("");
  const [groqModel, setGroqModel] = useState("whisper-large-v3-turbo");
  const [geminiLiveModel, setGeminiLiveModel] = useState(
    DEFAULT_GEMINI_LIVE_MODEL
  );
  const [sttAutoSleepEnabled, setSttAutoSleepEnabled] = useState(true);
  const [sttAutoSleepSecs, setSttAutoSleepSecs] = useState(8);

  const [vadSilenceMs, setVadSilenceMs] = useState(DEFAULT_VAD_SILENCE_MS);
  const [vadMaxChunkMs, setVadMaxChunkMs] = useState(DEFAULT_VAD_MAX_CHUNK_MS);
  const [vadRmsThreshold, setVadRmsThreshold] = useState(
    DEFAULT_VAD_RMS_THRESHOLD
  );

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
  const [hasElevenlabsKey, setHasElevenlabsKey] = useState(false);
  const [hasGoogleCredentials, setHasGoogleCredentials] = useState(false);
  const [hasGroqKey, setHasGroqKey] = useState(false);
  const [geminiKeyPreview, setGeminiKeyPreview] = useState("");
  const [openrouterKeyPreview, setOpenrouterKeyPreview] = useState("");
  const [nvidiaKeyPreview, setNvidiaKeyPreview] = useState("");
  const [elevenlabsKeyPreview, setElevenlabsKeyPreview] = useState("");
  const [googleCredentialsPreview, setGoogleCredentialsPreview] = useState("");
  const [groqKeyPreview, setGroqKeyPreview] = useState("");

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenrouterKey, setShowOpenrouterKey] = useState(false);
  const [showNvidiaKey, setShowNvidiaKey] = useState(false);
  const [showElevenlabsKey, setShowElevenlabsKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [testingStt, setTestingStt] = useState(false);
  const [sttTestResult, setSttTestResult] = useState<TestResult | null>(null);
  const [testingGoogleChirp, setTestingGoogleChirp] = useState(false);
  const [googleChirpTestResult, setGoogleChirpTestResult] =
    useState<TestResult | null>(null);
  const [testingGroq, setTestingGroq] = useState(false);
  const [groqTestResult, setGroqTestResult] = useState<TestResult | null>(null);
  const [testingGeminiLive, setTestingGeminiLive] = useState(false);
  const [geminiLiveTestResult, setGeminiLiveTestResult] =
    useState<TestResult | null>(null);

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

  // Respect ?tab=ai|stt|audio deep-link once on mount without needing Suspense
  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "ai" || param === "stt" || param === "audio") {
      setActiveTab(param);
    }
  }, []);

  const applyConfig = useCallback((cfg: PublicAppConfig) => {
    const normalizedAiProvider: AIProviderType =
      cfg.aiProvider === "openrouter"
        ? "openrouter"
        : cfg.aiProvider === "nvidia"
          ? "nvidia"
          : "gemini";
    const normalizedSttProvider: SttProviderType =
      cfg.sttProvider === "ai_provider" ||
      cfg.sttProvider === "elevenlabs" ||
      cfg.sttProvider === "elevenlabs_wss" ||
      cfg.sttProvider === "google_chirp_http" ||
      cfg.sttProvider === "google_chirp_grpc" ||
      cfg.sttProvider === "groq_whisper" ||
      cfg.sttProvider === "gemini_live"
        ? cfg.sttProvider
        : "elevenlabs";

    const normalized: PublicAppConfig = {
      ...cfg,
      aiProvider: normalizedAiProvider,
      geminiModel: cfg.geminiModel || "gemini-2.5-flash",
      openrouterModel: cfg.openrouterModel || "google/gemini-2.5-flash",
      nvidiaModel: cfg.nvidiaModel || "meta/llama-3.3-70b-instruct",
      sttProvider: normalizedSttProvider,
      elevenlabsModel: cfg.elevenlabsModel || "scribe_v3",
      elevenlabsRealtimeModel: cfg.elevenlabsRealtimeModel || "scribe_v3_live",
      elevenlabsUseKeyterms: Boolean(cfg.elevenlabsUseKeyterms),
      googleCloudProjectId: cfg.googleCloudProjectId || "",
      googleCloudLocation: cfg.googleCloudLocation || "asia-southeast1",
      googleCloudModel: cfg.googleCloudModel || "chirp_2",
      googleChirpGrpcProxyUrl:
        cfg.googleChirpGrpcProxyUrl || "ws://localhost:3001",
      googleChirpUsePhraseSet: cfg.googleChirpUsePhraseSet ?? true,
      groqModel: cfg.groqModel || "whisper-large-v3-turbo",
      geminiLiveModel: cfg.geminiLiveModel || DEFAULT_GEMINI_LIVE_MODEL,
      sttAutoSleepEnabled: cfg.sttAutoSleepEnabled ?? true,
      sttAutoSleepSecs:
        typeof cfg.sttAutoSleepSecs === "number" ? cfg.sttAutoSleepSecs : 8,
      vadSilenceMs:
        typeof cfg.vadSilenceMs === "number"
          ? cfg.vadSilenceMs
          : DEFAULT_VAD_SILENCE_MS,
      vadMaxChunkMs:
        typeof cfg.vadMaxChunkMs === "number"
          ? cfg.vadMaxChunkMs
          : DEFAULT_VAD_MAX_CHUNK_MS,
      vadRmsThreshold:
        typeof cfg.vadRmsThreshold === "number" &&
        Number.isFinite(cfg.vadRmsThreshold)
          ? cfg.vadRmsThreshold
          : DEFAULT_VAD_RMS_THRESHOLD,
    };

    setSavedConfig(normalized);
    setAiProvider(normalized.aiProvider);
    setGeminiModel(normalized.geminiModel);
    setOpenrouterModel(normalized.openrouterModel);
    setNvidiaModel(normalized.nvidiaModel);
    setHasGeminiKey(Boolean(normalized.hasGeminiKey));
    setHasOpenrouterKey(Boolean(normalized.hasOpenrouterKey));
    setHasNvidiaKey(Boolean(normalized.hasNvidiaKey));
    setGeminiKeyPreview(normalized.geminiKeyPreview || "");
    setOpenrouterKeyPreview(normalized.openrouterKeyPreview || "");
    setNvidiaKeyPreview(normalized.nvidiaKeyPreview || "");
    setSttProvider(normalized.sttProvider);
    setElevenlabsModel(normalized.elevenlabsModel);
    setElevenlabsRealtimeModel(normalized.elevenlabsRealtimeModel);
    setElevenlabsUseKeyterms(normalized.elevenlabsUseKeyterms);
    setHasElevenlabsKey(Boolean(normalized.hasElevenlabsKey));
    setElevenlabsKeyPreview(normalized.elevenlabsKeyPreview || "");
    setGoogleCloudProjectId(normalized.googleCloudProjectId);
    setGoogleCloudLocation(normalized.googleCloudLocation);
    setGoogleCloudModel(normalized.googleCloudModel);
    setHasGoogleCredentials(Boolean(normalized.hasGoogleCredentials));
    setGoogleCredentialsPreview(normalized.googleCredentialsPreview || "");
    setGoogleChirpGrpcProxyUrl(normalized.googleChirpGrpcProxyUrl);
    setGoogleChirpUsePhraseSet(normalized.googleChirpUsePhraseSet);
    setGroqModel(normalized.groqModel);
    setHasGroqKey(Boolean(normalized.hasGroqKey));
    setGroqKeyPreview(normalized.groqKeyPreview || "");
    setGeminiLiveModel(normalized.geminiLiveModel);
    setSttAutoSleepEnabled(normalized.sttAutoSleepEnabled);
    setSttAutoSleepSecs(normalized.sttAutoSleepSecs);
    setVadSilenceMs(normalized.vadSilenceMs);
    setVadMaxChunkMs(normalized.vadMaxChunkMs);
    setVadRmsThreshold(normalized.vadRmsThreshold ?? DEFAULT_VAD_RMS_THRESHOLD);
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
        sttProvider,
        elevenlabsModel: elevenlabsModel.trim() || "scribe_v3",
        elevenlabsRealtimeModel,
        elevenlabsUseKeyterms,
        googleCloudProjectId: googleCloudProjectId.trim(),
        googleCloudLocation: googleCloudLocation.trim() || "asia-southeast1",
        googleCloudModel: googleCloudModel.trim() || "chirp_2",
        googleChirpGrpcProxyUrl:
          googleChirpGrpcProxyUrl.trim() || "ws://localhost:3001",
        googleChirpUsePhraseSet,
        groqModel: groqModel.trim() || "whisper-large-v3-turbo",
        geminiLiveModel: geminiLiveModel.trim() || DEFAULT_GEMINI_LIVE_MODEL,
        sttAutoSleepEnabled,
        sttAutoSleepSecs,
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
      if (elevenlabsApiKey.trim()) {
        payload.elevenlabsApiKey = elevenlabsApiKey.trim();
      }
      if (googleCloudCredentialsJson.trim()) {
        payload.googleCloudCredentialsJson = googleCloudCredentialsJson.trim();
      }
      if (groqApiKey.trim()) {
        payload.groqApiKey = groqApiKey.trim();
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
      setElevenlabsApiKey("");
      setGoogleCloudCredentialsJson("");
      setGroqApiKey("");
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

  const handleTestSttConnection = async () => {
    setTestingStt(true);
    setSttTestResult(null);
    const activeSttModel = elevenlabsModel.trim() || "scribe_v3";

    try {
      const payload: Record<string, unknown> = {
        action: "test_stt",
        elevenlabsModel: activeSttModel,
      };
      if (elevenlabsApiKey.trim()) {
        payload.elevenlabsApiKey = elevenlabsApiKey.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && typeof data?.ok !== "boolean") {
        setSttTestResult({
          ok: false,
          provider: "elevenlabs",
          model: activeSttModel,
          message: data?.error || "Gagal menguji koneksi ElevenLabs.",
        });
        return;
      }

      setSttTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || "elevenlabs",
        model: data.model || activeSttModel,
        message:
          data.message ||
          (data.ok
            ? "Koneksi ElevenLabs berhasil."
            : "Koneksi ElevenLabs gagal."),
      });
    } catch {
      setSttTestResult({
        ok: false,
        provider: "elevenlabs",
        model: activeSttModel,
        message: "Kesalahan jaringan saat menguji koneksi ElevenLabs.",
      });
    } finally {
      setTestingStt(false);
    }
  };

  const handleTestGoogleChirp = async () => {
    setTestingGoogleChirp(true);
    setGoogleChirpTestResult(null);
    const activeModel = googleCloudModel.trim() || "chirp_2";

    try {
      const payload: Record<string, unknown> = {
        action: "test_google_chirp",
        googleCloudProjectId: googleCloudProjectId.trim(),
        googleCloudLocation: googleCloudLocation.trim() || "asia-southeast1",
        googleCloudModel: activeModel,
        googleChirpGrpcProxyUrl:
          googleChirpGrpcProxyUrl.trim() || "ws://localhost:3001",
      };
      if (googleCloudCredentialsJson.trim()) {
        payload.googleCloudCredentialsJson = googleCloudCredentialsJson.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && typeof data?.ok !== "boolean") {
        setGoogleChirpTestResult({
          ok: false,
          provider: "google_chirp",
          model: activeModel,
          message: data?.error || "Gagal menguji koneksi Google Chirp.",
        });
        return;
      }

      setGoogleChirpTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || "google_chirp",
        model: data.model || activeModel,
        message:
          data.message ||
          (data.ok
            ? "Koneksi Google Chirp berhasil."
            : "Koneksi Google Chirp gagal."),
        proxyOk: Boolean(data.proxyOk),
        proxyMessage:
          typeof data.proxyMessage === "string" ? data.proxyMessage : undefined,
      });
    } catch {
      setGoogleChirpTestResult({
        ok: false,
        provider: "google_chirp",
        model: activeModel,
        message: "Kesalahan jaringan saat menguji koneksi Google Chirp.",
      });
    } finally {
      setTestingGoogleChirp(false);
    }
  };

  const handleGoogleJsonFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setGoogleCloudCredentialsJson(text);
      const parsed = JSON.parse(text) as { project_id?: unknown };
      if (
        typeof parsed.project_id === "string" &&
        parsed.project_id.trim() &&
        !googleCloudProjectId.trim()
      ) {
        setGoogleCloudProjectId(parsed.project_id.trim());
      }
    } catch {
      // Allow server validation on save/test to explain malformed JSON
    }
  };

  const handleTestGroq = async () => {
    setTestingGroq(true);
    setGroqTestResult(null);
    const activeModel = groqModel.trim() || "whisper-large-v3-turbo";

    try {
      const payload: Record<string, unknown> = {
        action: "test_groq",
        groqModel: activeModel,
      };
      if (groqApiKey.trim()) {
        payload.groqApiKey = groqApiKey.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && typeof data?.ok !== "boolean") {
        setGroqTestResult({
          ok: false,
          provider: "groq_whisper",
          model: activeModel,
          message: data?.error || "Gagal menguji koneksi Groq Whisper.",
        });
        return;
      }

      setGroqTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || "groq_whisper",
        model: data.model || activeModel,
        message:
          data.message ||
          (data.ok
            ? "Koneksi Groq Whisper berhasil."
            : "Koneksi Groq Whisper gagal."),
      });
    } catch {
      setGroqTestResult({
        ok: false,
        provider: "groq_whisper",
        model: activeModel,
        message: "Kesalahan jaringan saat menguji koneksi Groq Whisper.",
      });
    } finally {
      setTestingGroq(false);
    }
  };

  const handleTestGeminiLive = async () => {
    setTestingGeminiLive(true);
    setGeminiLiveTestResult(null);
    const activeModel = geminiLiveModel.trim() || DEFAULT_GEMINI_LIVE_MODEL;

    try {
      const payload: Record<string, unknown> = {
        action: "test_gemini_live",
        geminiLiveModel: activeModel,
      };
      if (geminiApiKey.trim()) {
        payload.geminiApiKey = geminiApiKey.trim();
      }

      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok && typeof data?.ok !== "boolean") {
        setGeminiLiveTestResult({
          ok: false,
          provider: "gemini_live",
          model: activeModel,
          message: data?.error || "Gagal menguji koneksi Gemini Live API.",
        });
        return;
      }

      setGeminiLiveTestResult({
        ok: Boolean(data.ok),
        provider: data.provider || "gemini_live",
        model: data.model || activeModel,
        message:
          data.message ||
          (data.ok
            ? "Koneksi Gemini Live API berhasil."
            : "Koneksi Gemini Live API gagal."),
        availableModels: Array.isArray(data.availableModels)
          ? (data.availableModels as string[])
          : undefined,
      });
    } catch {
      setGeminiLiveTestResult({
        ok: false,
        provider: "gemini_live",
        model: activeModel,
        message: "Kesalahan jaringan saat menguji koneksi Gemini Live API.",
      });
    } finally {
      setTestingGeminiLive(false);
    }
  };

  const hasDirtyChanges = useMemo(() => {
    if (!savedConfig) return false;
    if (
      geminiApiKey.trim() ||
      openrouterApiKey.trim() ||
      nvidiaApiKey.trim() ||
      elevenlabsApiKey.trim() ||
      googleCloudCredentialsJson.trim() ||
      groqApiKey.trim()
    ) {
      return true;
    }

    return (
      aiProvider !== savedConfig.aiProvider ||
      (geminiModel.trim() || "gemini-2.5-flash") !== savedConfig.geminiModel ||
      (openrouterModel.trim() || "google/gemini-2.5-flash") !==
        savedConfig.openrouterModel ||
      (nvidiaModel.trim() || "meta/llama-3.3-70b-instruct") !==
        savedConfig.nvidiaModel ||
      sttProvider !== savedConfig.sttProvider ||
      (elevenlabsModel.trim() || "scribe_v3") !== savedConfig.elevenlabsModel ||
      elevenlabsRealtimeModel !== savedConfig.elevenlabsRealtimeModel ||
      elevenlabsUseKeyterms !== savedConfig.elevenlabsUseKeyterms ||
      googleCloudProjectId.trim() !== savedConfig.googleCloudProjectId ||
      (googleCloudLocation.trim() || "asia-southeast1") !==
        savedConfig.googleCloudLocation ||
      (googleCloudModel.trim() || "chirp_2") !== savedConfig.googleCloudModel ||
      (googleChirpGrpcProxyUrl.trim() || "ws://localhost:3001") !==
        savedConfig.googleChirpGrpcProxyUrl ||
      googleChirpUsePhraseSet !== savedConfig.googleChirpUsePhraseSet ||
      (groqModel.trim() || "whisper-large-v3-turbo") !==
        savedConfig.groqModel ||
      (geminiLiveModel.trim() || DEFAULT_GEMINI_LIVE_MODEL) !==
        savedConfig.geminiLiveModel ||
      sttAutoSleepEnabled !== savedConfig.sttAutoSleepEnabled ||
      sttAutoSleepSecs !== savedConfig.sttAutoSleepSecs ||
      vadSilenceMs !== savedConfig.vadSilenceMs ||
      vadMaxChunkMs !== savedConfig.vadMaxChunkMs ||
      vadRmsThreshold !==
        (savedConfig.vadRmsThreshold ?? DEFAULT_VAD_RMS_THRESHOLD)
    );
  }, [
    savedConfig,
    geminiApiKey,
    openrouterApiKey,
    nvidiaApiKey,
    elevenlabsApiKey,
    googleCloudCredentialsJson,
    groqApiKey,
    aiProvider,
    geminiModel,
    openrouterModel,
    nvidiaModel,
    sttProvider,
    elevenlabsModel,
    elevenlabsRealtimeModel,
    elevenlabsUseKeyterms,
    googleCloudProjectId,
    googleCloudLocation,
    googleCloudModel,
    googleChirpGrpcProxyUrl,
    googleChirpUsePhraseSet,
    groqModel,
    geminiLiveModel,
    sttAutoSleepEnabled,
    sttAutoSleepSecs,
    vadSilenceMs,
    vadMaxChunkMs,
    vadRmsThreshold,
  ]);

  const sttFamily = getSttFamily(sttProvider);
  const effectiveHasGeminiKey = hasGeminiKey || Boolean(geminiApiKey.trim());
  const effectiveHasOpenrouterKey =
    hasOpenrouterKey || Boolean(openrouterApiKey.trim());
  const effectiveHasNvidiaKey = hasNvidiaKey || Boolean(nvidiaApiKey.trim());
  const effectiveHasElevenlabsKey =
    hasElevenlabsKey || Boolean(elevenlabsApiKey.trim());
  const effectiveHasGoogleCreds =
    hasGoogleCredentials || Boolean(googleCloudCredentialsJson.trim());
  const effectiveHasGroqKey = hasGroqKey || Boolean(groqApiKey.trim());

  const hasExternalSttActive =
    (sttFamily === "gemini_live" && effectiveHasGeminiKey) ||
    (sttFamily === "elevenlabs" && effectiveHasElevenlabsKey) ||
    (sttFamily === "google_chirp" && effectiveHasGoogleCreds) ||
    (sttFamily === "groq_whisper" && effectiveHasGroqKey);

  const summaryInput = {
    aiProvider,
    geminiModel,
    openrouterModel,
    nvidiaModel,
    hasGeminiKey: effectiveHasGeminiKey,
    hasOpenrouterKey: effectiveHasOpenrouterKey,
    hasNvidiaKey: effectiveHasNvidiaKey,
    sttProvider,
    elevenlabsModel,
    elevenlabsRealtimeModel,
    hasElevenlabsKey: effectiveHasElevenlabsKey,
    googleCloudModel,
    hasGoogleCredentials: effectiveHasGoogleCreds,
    groqModel,
    hasGroqKey: effectiveHasGroqKey,
    geminiLiveModel,
  };
  const sttSummary = formatSttSummary(summaryInput)!;
  const translationSummary = formatTranslationSummary(summaryInput)!;

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <div className="flex items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-16 text-zinc-500 dark:text-zinc-400">
          <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-[#c96a22]" />
          <span className="text-sm">Memuat pengaturan...</span>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <form onSubmit={handleSave} className="space-y-5">
        {/* Top Header + Immediate Save Action */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="font-zh text-xs font-medium tracking-wide text-zinc-400 dark:text-zinc-500">
              Konfigurasi AI &amp; Audio · 系統設定
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
              Pengaturan
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Atur mesin pengenalan ucapan (STT), AI terjemahan, dan
              sensitivitas mikrofon dalam satu alur.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {hasDirtyChanges && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c96a22]" />
                Belum disimpan
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:opacity-60 cursor-pointer sm:text-sm"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              Simpan Pengaturan
            </button>
          </div>
        </div>

        {/* Save Notification immediately visible under header */}
        {saveNotice && (
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
              saveNotice.type === "success"
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                : "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-200"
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

        {/* Interactive Pipeline Overview Strip */}
        <section
          aria-label="Ringkasan alur pemrosesan aktif"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:p-4"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Alur Pemrosesan Aktif
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Klik tahap untuk mengedit
            </span>
          </div>

          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center">
            {/* Step 1: Audio & VAD */}
            <button
              type="button"
              onClick={() => setActiveTab("audio")}
              className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                activeTab === "audio"
                  ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300">
                <Sliders className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    1. Audio &amp; VAD
                  </span>
                </div>
                <p
                  title={`Ambang ${vadRmsThreshold.toFixed(3)} · ${
                    sttSummary.isStreaming
                      ? sttAutoSleepEnabled
                        ? `Sleep ${sttAutoSleepSecs}d`
                        : "Stream"
                      : `Jeda ${vadSilenceMs}ms`
                  }`}
                  className="font-mono-code truncate text-xs font-medium text-zinc-900 dark:text-zinc-100"
                >
                  Ambang {vadRmsThreshold.toFixed(3)} ·{" "}
                  {sttSummary.isStreaming
                    ? sttAutoSleepEnabled
                      ? `Sleep ${sttAutoSleepSecs}d`
                      : "Stream"
                    : `Jeda ${vadSilenceMs}ms`}
                </p>
              </div>
            </button>

            <ChevronRight className="mx-auto hidden h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-700 md:block" />

            {/* Step 2: Speech-to-Text */}
            <button
              type="button"
              onClick={() => setActiveTab("stt")}
              className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                activeTab === "stt"
                  ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300">
                <Mic className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    2. Speech-to-Text
                  </span>
                  <span
                    title={
                      sttSummary.isReady
                        ? "Kredensial STT siap"
                        : "Kredensial STT belum diisi"
                    }
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      sttSummary.isReady ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                  />
                </div>
                <p
                  title={`${sttSummary.providerLabel} (${sttSummary.transportLabel}) · ${sttSummary.modelLabel}`}
                  className="font-mono-code truncate text-xs font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {sttSummary.providerLabel} ({sttSummary.transportLabel}) ·{" "}
                  {sttSummary.modelLabel}
                </p>
              </div>
            </button>

            <ChevronRight className="mx-auto hidden h-4 w-4 shrink-0 text-zinc-300 dark:text-zinc-700 md:block" />

            {/* Step 3: AI Terjemahan */}
            <button
              type="button"
              onClick={() => setActiveTab("ai")}
              className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                activeTab === "ai"
                  ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]"
              }`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-zinc-600 dark:text-zinc-300">
                <Languages className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    3. AI Terjemahan
                  </span>
                  <span
                    title={
                      translationSummary.isReady
                        ? "API Key AI siap"
                        : "API Key AI belum diisi"
                    }
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      translationSummary.isReady
                        ? "bg-emerald-500"
                        : "bg-amber-500"
                    }`}
                  />
                </div>
                <p
                  title={`${translationSummary.providerLabel} · ${translationSummary.modelLabel}`}
                  className="font-mono-code truncate text-xs font-medium text-zinc-900 dark:text-zinc-100"
                >
                  {translationSummary.providerLabel} ·{" "}
                  {translationSummary.modelLabel}
                </p>
              </div>
            </button>
          </div>
        </section>

        {/* 3-Tab Segmented Navigation */}
        <div
          role="tablist"
          aria-label="Kategori Pengaturan"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "audio"}
            onClick={() => setActiveTab("audio")}
            className={`flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer sm:text-sm ${
              activeTab === "audio"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            <Sliders className="h-4 w-4 shrink-0" />
            <span className="truncate">Audio &amp; VAD</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "stt"}
            onClick={() => setActiveTab("stt")}
            className={`flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer sm:text-sm ${
              activeTab === "stt"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            <Volume2 className="h-4 w-4 shrink-0" />
            <span className="truncate">Speech-to-Text</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ai"}
            onClick={() => setActiveTab("ai")}
            className={`flex min-w-0 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer sm:text-sm ${
              activeTab === "ai"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                : "text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            <Cpu className="h-4 w-4 shrink-0" />
            <span className="truncate">AI Terjemahan</span>
          </button>
        </div>

        {/* TAB 1: AI Terjemahan */}
        {activeTab === "ai" && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <div className="mb-4 flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
                  <Cpu className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Pilih Provider AI Terjemahan
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Digunakan untuk menerjemahkan transkrip, konteks kamus
                    istilah, dan menyusun notulensi.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {/* Google Gemini Direct */}
                <button
                  type="button"
                  onClick={() => setAiProvider("gemini")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    aiProvider === "gemini"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Sparkles className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                      Gemini Direct
                    </span>
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                        aiProvider === "gemini"
                          ? "border-[#c96a22] bg-[#c96a22]"
                          : "border-zinc-300 dark:border-zinc-600"
                      }`}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Google AI Studio. Latensi rendah, dukungan audio multimodal
                    native terbaik untuk ID &amp;{" "}
                    <span className="font-zh">繁體中文</span>.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasGeminiKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Key tersimpan ({geminiKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Key belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* OpenRouter */}
                <button
                  type="button"
                  onClick={() => setAiProvider("openrouter")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    aiProvider === "openrouter"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <KeyRound className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                      OpenRouter
                    </span>
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                        aiProvider === "openrouter"
                          ? "border-[#c96a22] bg-[#c96a22]"
                          : "border-zinc-300 dark:border-zinc-600"
                      }`}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Gateway API terpadu untuk berbagai model audio &amp; teks
                    (Gemini, GPT-4o Audio, dll.).
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasOpenrouterKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Key tersimpan ({openrouterKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Key belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* NVIDIA NIM */}
                <button
                  type="button"
                  onClick={() => setAiProvider("nvidia")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    aiProvider === "nvidia"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Cpu className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                      NVIDIA NIM
                    </span>
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                        aiProvider === "nvidia"
                          ? "border-[#c96a22] bg-[#c96a22]"
                          : "border-zinc-300 dark:border-zinc-600"
                      }`}
                    />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Endpoint{" "}
                    <span className="font-mono-code">build.nvidia.com</span>{" "}
                    untuk model Llama, Qwen, DeepSeek, dan teks/notulensi.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasNvidiaKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Key tersimpan ({nvidiaKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Key belum diisi
                      </span>
                    )}
                  </div>
                </button>
              </div>
            </section>

            {/* Unified Configuration Card with Top-Right Test Koneksi AI */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
                    <KeyRound className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                        Model &amp; API Key
                      </h2>
                      <span className="rounded-full border border-[#c96a22]/25 bg-[#c96a22]/10 px-2 py-0.5 text-[10px] font-semibold text-[#c96a22] dark:text-[#e08238]">
                        Provider Aktif
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {aiProvider === "gemini"
                        ? "Konfigurasi Google Gemini API (Direct)"
                        : aiProvider === "openrouter"
                          ? "Konfigurasi OpenRouter"
                          : "Konfigurasi NVIDIA NIM"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleTestConnection()}
                  disabled={testing || saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                  ) : (
                    <PlugZap className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                  )}
                  Test Koneksi AI
                </button>
              </div>

              {/* Inline AI Test Result Banner directly under the card header */}
              {testResult && (
                <div
                  className={`mb-5 rounded-xl border p-3.5 text-xs ${
                    testResult.ok
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                      : "border-rose-500/25 bg-rose-500/10 text-rose-900 dark:text-rose-100"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {testResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                    <div>
                      <p className="font-semibold">
                        {testResult.ok
                          ? "Test Koneksi AI Berhasil"
                          : "Test Koneksi AI Gagal"}
                      </p>
                      <p className="mt-0.5 opacity-90">
                        Provider:{" "}
                        <span className="font-mono-code font-semibold">
                          {testResult.provider}
                        </span>{" "}
                        · Model:{" "}
                        <span className="font-mono-code font-semibold">
                          {testResult.model}
                        </span>
                      </p>
                      <p className="mt-1">{testResult.message}</p>
                    </div>
                  </div>
                </div>
              )}

              {aiProvider === "gemini" && (
                <div className="space-y-5">
                  <div>
                    <label
                      htmlFor="gemini-key"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                        className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-3.5 pr-10 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowGeminiKey((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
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
                    hasExternalStt={hasExternalSttActive}
                  />
                </div>
              )}

              {aiProvider === "openrouter" && (
                <div className="space-y-5">
                  <div>
                    <label
                      htmlFor="openrouter-key"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                        className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-3.5 pr-10 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOpenrouterKey((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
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
                    onLoadModels={() =>
                      void fetchModelsForProvider("openrouter")
                    }
                    hasExternalStt={hasExternalSttActive}
                  />
                </div>
              )}

              {aiProvider === "nvidia" && (
                <div className="space-y-5">
                  <div>
                    <label
                      htmlFor="nvidia-key"
                      className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                        className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-3.5 pr-10 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNvidiaKey((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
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
                    hasExternalStt={hasExternalSttActive}
                  />
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: Speech-to-Text (STT) */}
        {activeTab === "stt" && (
          <div className="space-y-5">
            {/* 4 Provider Family Cards */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              <div className="mb-4 flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
                  <Volume2 className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Pilih Mesin Identifikasi Kata (Speech-to-Text)
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Mengubah suara pembicara menjadi teks sebelum diterjemahkan
                    oleh AI Provider pilihan Anda.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {/* Family 0: Gemini Live API (WSS · 1 Key) */}
                <button
                  type="button"
                  onClick={() => setSttProvider("gemini_live")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    sttFamily === "gemini_live"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Sparkles className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                      Gemini Live API
                    </span>
                    <span className="font-mono-code rounded-md bg-[#c96a22]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#b35a17] dark:bg-[#e08238]/20 dark:text-[#e08238]">
                      WSS · 1 KEY
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Streaming audio live langsung ke Google via{" "}
                    <span className="font-mono-code">BidiGenerateContent</span>.
                    Kuat untuk ID ↔ <span className="font-zh">繁體中文</span>,
                    tanpa proxy, cukup 1 Gemini API Key.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {effectiveHasGeminiKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Gemini Key siap ({geminiKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Gemini API Key belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* Family 1: Groq Whisper */}
                <button
                  type="button"
                  onClick={() => setSttProvider("groq_whisper")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    sttFamily === "groq_whisper"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Zap className="h-3.5 w-3.5 text-amber-500" />
                      Groq Whisper
                    </span>
                    <span className="font-mono-code rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      HTTP · HEMAT
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Super cepat &amp; paling ekonomis untuk BYOK (
                    <span className="font-mono-code">
                      whisper-large-v3-turbo
                    </span>
                    ). 0 biaya saat hening, jalan di Vercel &amp; lokal.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasGroqKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Key tersimpan ({groqKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Key belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* Family 2: ElevenLabs Scribe (HTTP + WSS) */}
                <button
                  type="button"
                  onClick={() =>
                    setSttProvider((prev) =>
                      prev === "elevenlabs" || prev === "elevenlabs_wss"
                        ? prev
                        : "elevenlabs"
                    )
                  }
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    sttFamily === "elevenlabs"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Radio className="h-3.5 w-3.5 text-sky-500" />
                      ElevenLabs Scribe
                    </span>
                    <span className="font-mono-code rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                      HTTP / WSS
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Pilih potongan VAD (<span className="font-mono-code">HTTP</span>)
                    atau streaming real-time ~150ms (
                    <span className="font-mono-code">WSS</span>) dengan
                    Auto-Sleep.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasElevenlabsKey ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Key tersimpan ({elevenlabsKeyPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Key belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* Family 3: Google Chirp (REST + gRPC) */}
                <button
                  type="button"
                  onClick={() =>
                    setSttProvider((prev) =>
                      prev === "google_chirp_http" ||
                      prev === "google_chirp_grpc"
                        ? prev
                        : "google_chirp_http"
                    )
                  }
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                    sttFamily === "google_chirp"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Cloud className="h-3.5 w-3.5 text-emerald-500" />
                      Google Chirp (STT v2)
                    </span>
                    <span className="font-mono-code rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      REST / gRPC
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Mendukung <span className="font-mono-code">REST/HTTPS</span>{" "}
                    tanpa gRPC maupun streaming gRPC, plus{" "}
                    <span className="font-mono-code">PhraseSet</span> gratis.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    {hasGoogleCredentials ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ SA tersimpan ({googleCredentialsPreview || "aktif"})
                      </span>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-500">
                        • Service Account belum diisi
                      </span>
                    )}
                  </div>
                </button>

                {/* Family 4: AI Provider Langsung (full-width compact row below 2x2 grid) */}
                <button
                  type="button"
                  onClick={() => setSttProvider("ai_provider")}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition-colors cursor-pointer sm:col-span-2 ${
                    sttFamily === "ai_provider"
                      ? "border-[#c96a22] bg-[#c96a22]/5 ring-1 ring-[#c96a22]/25 dark:bg-[#e08238]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 hover:border-[var(--border-strong)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      <Sparkles className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                      AI Provider Langsung
                    </span>
                    <span className="font-mono-code rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                      MULTIMODAL
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Audio dikirim langsung ke model multimodal AI aktif (Gemini /
                    OpenRouter) untuk transkrip &amp; terjemahan dalam 1 panggilan.
                  </p>
                  <div className="mt-3 text-[11px] font-medium">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Menggunakan {translationSummary.providerLabel} ·{" "}
                      <span className="font-mono-code">
                        {translationSummary.modelLabel}
                      </span>
                    </span>
                  </div>
                </button>
              </div>
            </section>

            {/* Unified STT Configuration Card with Top-Right Contextual Test */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
              {sttFamily === "gemini_live" && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#c96a22]/10 text-[#c96a22] dark:text-[#e08238]">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                            Konfigurasi Gemini Live API
                          </h2>
                          <span className="font-mono-code rounded-md bg-[#c96a22]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#b35a17] dark:bg-[#e08238]/20 dark:text-[#e08238]">
                            WSS · EPHEMERAL TOKEN
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          WebSocket real-time dengan token sementara{" "}
                          <span className="font-mono-code">v1alpha</span>,
                          Auto-Sleep, dan rotasi sesi otomatis tiap 4 menit.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleTestGeminiLive()}
                      disabled={testingGeminiLive || saving}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
                    >
                      {testingGeminiLive ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                      ) : (
                        <PlugZap className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                      )}
                      Test Koneksi Gemini Live
                    </button>
                  </div>

                  {geminiLiveTestResult && (
                    <div
                      className={`mb-5 rounded-xl border px-3.5 py-3 text-xs ${
                        geminiLiveTestResult.ok
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                          : "border-rose-500/25 bg-rose-500/10 text-rose-900 dark:text-rose-100"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {geminiLiveTestResult.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span>{geminiLiveTestResult.message}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-5">
                    {/* Shared Gemini API Key Status Card */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-xs">
                      <div>
                        <span className="text-zinc-500 dark:text-zinc-400">
                          Menggunakan Gemini API Key dari tab AI Terjemahan:
                        </span>
                        <p className="mt-0.5 font-medium text-zinc-900 dark:text-zinc-100">
                          {effectiveHasGeminiKey ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              ✓ Key siap ({geminiKeyPreview || "terisi"})
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-300">
                              • Gemini API Key belum diisi
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab("ai")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 cursor-pointer"
                      >
                        Atur Gemini API Key
                        <ArrowRight className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="gemini-live-model"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Model Gemini Live (BidiGenerateContent)
                      </label>
                      <input
                        id="gemini-live-model"
                        type="text"
                        value={geminiLiveModel}
                        onChange={(e) => setGeminiLiveModel(e.target.value)}
                        placeholder={DEFAULT_GEMINI_LIVE_MODEL}
                        className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          Preset:
                        </span>
                        {Array.from(
                          new Set([
                            ...GEMINI_LIVE_MODELS,
                            ...(geminiLiveTestResult?.availableModels ?? []),
                          ])
                        ).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setGeminiLiveModel(preset)}
                            className={`font-mono-code inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                              geminiLiveModel === preset
                                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Klik{" "}
                        <strong className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Test Koneksi Gemini Live
                        </strong>{" "}
                        untuk memeriksa model{" "}
                        <span className="font-mono-code">
                          bidiGenerateContent
                        </span>{" "}
                        yang aktif di API Key Anda.
                      </p>
                    </div>

                    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sttAutoSleepEnabled}
                          onChange={(e) =>
                            setSttAutoSleepEnabled(e.target.checked)
                          }
                          className="mt-0.5 accent-[#c96a22]"
                        />
                        <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
                          <strong className="inline-flex items-center gap-1 font-semibold">
                            <Moon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                            Auto-Sleep saat hening + rotasi sesi 4 menit
                          </strong>
                          <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                            Menutup WebSocket saat jeda panjang agar konsumsi
                            token nol, serta merotasi sesi tiap 4 menit agar
                            jendela konteks tidak membengkak pada acara panjang.
                          </span>
                        </span>
                      </label>

                      {sttAutoSleepEnabled && (
                        <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] pt-2.5">
                          <label
                            htmlFor="gemini-live-autosleep-secs"
                            className="text-xs text-zinc-600 dark:text-zinc-400"
                          >
                            Tidur setelah hening:
                          </label>
                          <select
                            id="gemini-live-autosleep-secs"
                            value={sttAutoSleepSecs}
                            onChange={(e) =>
                              setSttAutoSleepSecs(Number(e.target.value))
                            }
                            className="font-mono-code rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-zinc-900 dark:text-zinc-100"
                          >
                            {AUTO_SLEEP_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {s} detik
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {sttFamily === "groq_whisper" && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        <Zap className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                            Konfigurasi Groq Whisper
                          </h2>
                          <span className="font-mono-code rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            HTTP
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Transkripsi audio cepat via REST API Groq dengan
                          dukungan kamus istilah otomatis.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleTestGroq()}
                      disabled={testingGroq || saving}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
                    >
                      {testingGroq ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                      ) : (
                        <PlugZap className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                      )}
                      Test Koneksi Groq
                    </button>
                  </div>

                  {groqTestResult && (
                    <div
                      className={`mb-5 rounded-xl border px-3.5 py-3 text-xs ${
                        groqTestResult.ok
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                          : "border-rose-500/25 bg-rose-500/10 text-rose-900 dark:text-rose-100"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {groqTestResult.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span>{groqTestResult.message}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-5">
                    <div>
                      <label
                        htmlFor="groq-key"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Groq API Key
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="groq-key"
                          type={showGroqKey ? "text" : "password"}
                          autoComplete="off"
                          value={groqApiKey}
                          onChange={(e) => setGroqApiKey(e.target.value)}
                          placeholder={
                            hasGroqKey
                              ? `Tersimpan: ${groqKeyPreview || "••••••••"} (kosongkan jika tidak ingin mengubah)`
                              : "gsk_..."
                          }
                          className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-3.5 pr-10 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowGroqKey((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                          aria-label="Tampilkan atau sembunyikan Groq API Key"
                        >
                          {showGroqKey ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="groq-model"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Model Groq Whisper
                      </label>
                      <input
                        id="groq-model"
                        type="text"
                        value={groqModel}
                        onChange={(e) => setGroqModel(e.target.value)}
                        placeholder="whisper-large-v3-turbo"
                        className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          Preset:
                        </span>
                        {GROQ_WHISPER_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setGroqModel(preset)}
                            className={`font-mono-code inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                              groqModel === preset
                                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Kamus Istilah otomatis disisipkan sebagai{" "}
                        <span className="font-mono-code">prompt</span>{" "}
                        pengenalan kata secara gratis, dan hasil transkrip
                        diterjemahkan oleh AI Provider pilihan Anda.
                      </p>
                    </div>
                  </div>
                </>
              )}

              {sttFamily === "elevenlabs" && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                        <Radio className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                            Konfigurasi ElevenLabs Scribe
                          </h2>
                          <span className="font-mono-code rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                            {sttProvider === "elevenlabs_wss" ? "WSS" : "HTTP"}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {sttProvider === "elevenlabs_wss"
                            ? "Streaming real-time kata-per-kata lewat WebSocket dengan Auto-Sleep."
                            : "Potongan audio berbasis VAD lewat HTTP REST, 0 kredit saat hening."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href="/test-scribe"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                        Diagnostik WSS
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleTestSttConnection()}
                        disabled={testingStt || saving}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
                      >
                        {testingStt ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                        ) : (
                          <PlugZap className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                        )}
                        Test Koneksi ElevenLabs
                      </button>
                    </div>
                  </div>

                  {sttTestResult && (
                    <div
                      className={`mb-5 rounded-xl border px-3.5 py-3 text-xs ${
                        sttTestResult.ok
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                          : "border-rose-500/25 bg-rose-500/10 text-rose-900 dark:text-rose-100"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {sttTestResult.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span>{sttTestResult.message}</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-5">
                    {/* Segmented Transport Switch */}
                    <div>
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Metode Transpor ElevenLabs
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                        <button
                          type="button"
                          onClick={() => setSttProvider("elevenlabs")}
                          className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            sttProvider === "elevenlabs"
                              ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                          }`}
                        >
                          HTTP Chunk (VAD · 0 saat hening)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSttProvider("elevenlabs_wss")}
                          className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            sttProvider === "elevenlabs_wss"
                              ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                          }`}
                        >
                          Realtime Streaming (WSS · ~150ms)
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="elevenlabs-key"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        ElevenLabs API Key
                      </label>
                      <div className="relative mt-1.5">
                        <input
                          id="elevenlabs-key"
                          type={showElevenlabsKey ? "text" : "password"}
                          autoComplete="off"
                          value={elevenlabsApiKey}
                          onChange={(e) => setElevenlabsApiKey(e.target.value)}
                          placeholder={
                            hasElevenlabsKey
                              ? `Tersimpan: ${elevenlabsKeyPreview || "••••••••"} (kosongkan jika tidak ingin mengubah)`
                              : "sk_..."
                          }
                          className="font-mono-code w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2 pl-3.5 pr-10 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowElevenlabsKey((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                          aria-label="Tampilkan atau sembunyikan ElevenLabs API Key"
                        >
                          {showElevenlabsKey ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {sttProvider === "elevenlabs" ? (
                      <div>
                        <label
                          htmlFor="elevenlabs-model"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Model ElevenLabs Speech-to-Text (HTTP)
                        </label>
                        <input
                          id="elevenlabs-model"
                          type="text"
                          value={elevenlabsModel}
                          onChange={(e) => setElevenlabsModel(e.target.value)}
                          placeholder="scribe_v3"
                          className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                        />
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                            Preset:
                          </span>
                          {ELEVENLABS_STT_PRESETS.map((preset) => {
                            const isSelected = elevenlabsModel === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setElevenlabsModel(preset)}
                                className={`font-mono-code inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                    : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                                }`}
                              >
                                {preset}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <label
                            htmlFor="elevenlabs-realtime-model"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Model ElevenLabs Realtime (WSS)
                          </label>
                          <select
                            id="elevenlabs-realtime-model"
                            value={elevenlabsRealtimeModel}
                            onChange={(e) =>
                              setElevenlabsRealtimeModel(
                                e.target.value as ElevenLabsRealtimeModel
                              )
                            }
                            className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none dark:text-zinc-100"
                          >
                            {ELEVENLABS_REALTIME_MODELS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sttAutoSleepEnabled}
                              onChange={(e) =>
                                setSttAutoSleepEnabled(e.target.checked)
                              }
                              className="mt-0.5 accent-[#c96a22]"
                            />
                            <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
                              <strong className="inline-flex items-center gap-1 font-semibold">
                                <Moon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                                Auto-Sleep saat hening (0 kredit saat jeda)
                              </strong>
                              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                                Menutup koneksi WebSocket otomatis ketika hening
                                dan menyambung kembali saat ada suara.
                              </span>
                            </span>
                          </label>

                          {sttAutoSleepEnabled && (
                            <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] pt-2.5">
                              <label
                                htmlFor="el-autosleep-secs"
                                className="text-xs text-zinc-600 dark:text-zinc-400"
                              >
                                Tidur setelah hening:
                              </label>
                              <select
                                id="el-autosleep-secs"
                                value={sttAutoSleepSecs}
                                onChange={(e) =>
                                  setSttAutoSleepSecs(Number(e.target.value))
                                }
                                className="font-mono-code rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-zinc-900 dark:text-zinc-100"
                              >
                                {AUTO_SLEEP_OPTIONS.map((s) => (
                                  <option key={s} value={s}>
                                    {s} detik
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={elevenlabsUseKeyterms}
                        onChange={(e) =>
                          setElevenlabsUseKeyterms(e.target.checked)
                        }
                        className="mt-0.5 accent-[#c96a22]"
                      />
                      <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
                        <strong className="font-semibold">
                          Kirim Kamus Istilah sebagai keyterms ke ElevenLabs
                          (+20% kredit)
                        </strong>
                        <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                          Default nonaktif untuk menghemat 20% kredit
                          ElevenLabs. Kamus Istilah tetap otomatis dipakai pada
                          tahap terjemahan AI.
                        </span>
                      </span>
                    </label>
                  </div>
                </>
              )}

              {sttFamily === "google_chirp" && (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        <Cloud className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                            Konfigurasi Google Chirp (STT v2)
                          </h2>
                          <span className="font-mono-code rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {sttProvider === "google_chirp_grpc"
                              ? "gRPC"
                              : "REST"}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {sttProvider === "google_chirp_grpc"
                            ? "Realtime gRPC streaming lewat proxy lokal dengan fallback otomatis ke HTTP."
                            : "REST/HTTPS murni tanpa gRPC, cocok untuk deployment serverless/Vercel."}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleTestGoogleChirp()}
                      disabled={testingGoogleChirp || saving}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 disabled:opacity-60 cursor-pointer"
                    >
                      {testingGoogleChirp ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                      ) : (
                        <PlugZap className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                      )}
                      Test Koneksi Google Chirp
                    </button>
                  </div>

                  {googleChirpTestResult && (
                    <div
                      className={`mb-5 space-y-1.5 rounded-xl border px-3.5 py-3 text-xs ${
                        googleChirpTestResult.ok
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                          : "border-rose-500/25 bg-rose-500/10 text-rose-900 dark:text-rose-100"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {googleChirpTestResult.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        )}
                        <span>{googleChirpTestResult.message}</span>
                      </div>
                      {googleChirpTestResult.proxyMessage && (
                        <p
                          className={`pl-6 text-[11px] ${
                            googleChirpTestResult.proxyOk
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {googleChirpTestResult.proxyMessage}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-5">
                    {/* Segmented Transport Switch */}
                    <div>
                      <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                        Metode Transpor Google Chirp
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                        <button
                          type="button"
                          onClick={() => setSttProvider("google_chirp_http")}
                          className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            sttProvider === "google_chirp_http"
                              ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                          }`}
                        >
                          REST / HTTP (Tanpa gRPC · Vercel OK)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSttProvider("google_chirp_grpc")}
                          className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            sttProvider === "google_chirp_grpc"
                              ? "bg-[var(--bg-surface)] text-zinc-900 shadow-xs ring-1 ring-[var(--border-subtle)] dark:text-zinc-100"
                              : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                          }`}
                        >
                          gRPC Streaming (Proxy Lokal)
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="google-credentials-json"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Google Cloud Service Account JSON
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 cursor-pointer">
                          <Upload className="h-3 w-3" />
                          Unggah File .json
                          <input
                            type="file"
                            accept=".json,application/json"
                            onChange={(e) => void handleGoogleJsonFileUpload(e)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <textarea
                        id="google-credentials-json"
                        rows={4}
                        value={googleCloudCredentialsJson}
                        onChange={(e) =>
                          setGoogleCloudCredentialsJson(e.target.value)
                        }
                        placeholder={
                          hasGoogleCredentials
                            ? `Tersimpan terenkripsi: ${googleCredentialsPreview || "Service Account aktif"} (kosongkan jika tidak ingin mengubah)`
                            : 'Tempel isi file JSON Service Account Google Cloud ({ "type": "service_account", "project_id": "...", "client_email": "...", "private_key": "..." })'
                        }
                        className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/15 dark:text-zinc-100"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="google-project-id"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Google Cloud Project ID
                        </label>
                        <input
                          id="google-project-id"
                          type="text"
                          value={googleCloudProjectId}
                          onChange={(e) =>
                            setGoogleCloudProjectId(e.target.value)
                          }
                          placeholder="Otomatis dari JSON jika kosong"
                          className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none dark:text-zinc-100"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="google-location"
                          className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          Region / Location
                        </label>
                        <input
                          id="google-location"
                          type="text"
                          value={googleCloudLocation}
                          onChange={(e) =>
                            setGoogleCloudLocation(e.target.value)
                          }
                          placeholder="asia-southeast1"
                          className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none dark:text-zinc-100"
                        />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {GOOGLE_LOCATION_PRESETS.map((loc) => (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => setGoogleCloudLocation(loc)}
                              className={`font-mono-code rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                                googleCloudLocation === loc
                                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                  : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] dark:text-zinc-400"
                              }`}
                            >
                              {loc}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="google-chirp-model"
                        className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Model Google Chirp (STT v2)
                      </label>
                      <input
                        id="google-chirp-model"
                        type="text"
                        value={googleCloudModel}
                        onChange={(e) => setGoogleCloudModel(e.target.value)}
                        placeholder="chirp_2"
                        className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:bg-[var(--bg-surface)] focus:outline-none dark:text-zinc-100"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                          Preset:
                        </span>
                        {GOOGLE_CHIRP_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setGoogleCloudModel(preset)}
                            className={`font-mono-code rounded-lg px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                              googleCloudModel === preset
                                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                                : "bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] dark:text-zinc-400"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={googleChirpUsePhraseSet}
                        onChange={(e) =>
                          setGoogleChirpUsePhraseSet(e.target.checked)
                        }
                        className="mt-0.5 accent-[#c96a22]"
                      />
                      <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
                        <strong className="font-semibold">
                          Gunakan Kamus Istilah via Google PhraseSet (gratis
                          tanpa surcharge)
                        </strong>
                        <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                          Meningkatkan akurasi pengenalan istilah Yi Guan Dao /
                          Buddha Dharma / Konstruksi tanpa biaya tambahan.
                        </span>
                      </span>
                    </label>

                    {sttProvider === "google_chirp_grpc" && (
                      <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                        <div>
                          <label
                            htmlFor="google-grpc-proxy"
                            className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            URL WebSocket-to-gRPC Proxy
                          </label>
                          <input
                            id="google-grpc-proxy"
                            type="text"
                            value={googleChirpGrpcProxyUrl}
                            onChange={(e) =>
                              setGoogleChirpGrpcProxyUrl(e.target.value)
                            }
                            placeholder="ws://localhost:3001"
                            className="font-mono-code mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-zinc-900 dark:text-zinc-100"
                          />
                          <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Jalankan{" "}
                            <span className="font-mono-code font-semibold">
                              pnpm dev:grpc
                            </span>{" "}
                            di terminal untuk menyalakan proxy gRPC lokal
                            (rotasi otomatis tiap 4,5 menit). Jika proxy tidak
                            aktif, Studio otomatis fallback ke mode HTTP Chunk.
                          </p>
                        </div>

                        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sttAutoSleepEnabled}
                              onChange={(e) =>
                                setSttAutoSleepEnabled(e.target.checked)
                              }
                              className="mt-0.5 accent-[#c96a22]"
                            />
                            <span className="leading-relaxed text-zinc-700 dark:text-zinc-300">
                              <strong className="inline-flex items-center gap-1 font-semibold">
                                <Moon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                                Auto-Sleep saat hening
                              </strong>
                            </span>
                          </label>
                          {sttAutoSleepEnabled && (
                            <div className="flex items-center gap-3 pl-5">
                              <label
                                htmlFor="grpc-autosleep-secs"
                                className="text-xs text-zinc-600 dark:text-zinc-400"
                              >
                                Tidur setelah hening:
                              </label>
                              <select
                                id="grpc-autosleep-secs"
                                value={sttAutoSleepSecs}
                                onChange={(e) =>
                                  setSttAutoSleepSecs(Number(e.target.value))
                                }
                                className="font-mono-code rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-zinc-900 dark:text-zinc-100"
                              >
                                {AUTO_SLEEP_OPTIONS.map((s) => (
                                  <option key={s} value={s}>
                                    {s} detik
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {sttFamily === "ai_provider" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
                        <Sparkles className="h-4 w-4" />
                      </span>
                      <div>
                        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                          Mode AI Provider Langsung (Multimodal)
                        </h2>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Tidak membutuhkan API Key STT terpisah — audio diproses
                          langsung oleh AI Terjemahan.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab("ai")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 cursor-pointer"
                    >
                      Atur Model AI Terjemahan
                      <ArrowRight className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
                    </button>
                  </div>

                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-zinc-500 dark:text-zinc-400">
                          Model aktif saat ini:
                        </span>
                        <p className="font-mono-code mt-0.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {translationSummary.providerLabel} ·{" "}
                          {translationSummary.modelLabel}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
                          translationSummary.isReady
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            translationSummary.isReady
                              ? "bg-emerald-500"
                              : "bg-amber-500"
                          }`}
                        />
                        {translationSummary.isReady
                          ? "API Key siap"
                          : "API Key belum diisi"}
                      </span>
                    </div>
                    <p className="mt-2 leading-relaxed text-zinc-500 dark:text-zinc-400">
                      Pastikan model pada tab{" "}
                      <strong className="text-zinc-700 dark:text-zinc-200">
                        AI Terjemahan
                      </strong>{" "}
                      mendukung input audio langsung (misalnya{" "}
                      <span className="font-mono-code">gemini-2.5-flash</span>{" "}
                      atau{" "}
                      <span className="font-mono-code">
                        openai/gpt-4o-audio-preview
                      </span>
                      ).
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: Audio & VAD */}
        {activeTab === "audio" && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-zinc-700 dark:text-zinc-300">
                  <Sliders className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Pengaturan Audio &amp; VAD
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sesuaikan ambang suara mikrofon dan durasi pemotongan segmen
                    otomatis.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setVadRmsThreshold(DEFAULT_VAD_RMS_THRESHOLD);
                  setVadSilenceMs(DEFAULT_VAD_SILENCE_MS);
                  setVadMaxChunkMs(DEFAULT_VAD_MAX_CHUNK_MS);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset ke Default
              </button>
            </div>

            {/* Contextual note reflecting active STT mode */}
            <div className="mb-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
              {sttSummary.isStreaming ? (
                <span>
                  Mode aktif:{" "}
                  <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {sttSummary.providerLabel} ({sttSummary.transportLabel})
                  </strong>
                  . Ambang VAD dipakai untuk deteksi suara &amp; pemicu
                  Auto-Sleep; parameter jeda hening &amp; maks durasi segmen
                  otomatis aktif jika terjadi fallback ke HTTP Chunk.
                </span>
              ) : (
                <span>
                  Mode aktif:{" "}
                  <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                    {sttSummary.providerLabel} ({sttSummary.transportLabel})
                  </strong>
                  . Ketiga parameter di bawah langsung mengatur sensitivitas
                  rekam dan kapan potongan audio dikirim ke server.
                </span>
              )}
            </div>

            <div className="space-y-6">
              {/* VAD Threshold Slider */}
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="vad-rms-threshold"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    <Mic className="h-3.5 w-3.5 text-zinc-400" />
                    Sensitivitas Mikrofon / Ambang Suara (VAD Threshold)
                  </label>
                  <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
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
                  className="mt-3 w-full cursor-pointer accent-[#c96a22]"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span>Sangat Peka (0.004)</span>
                  <span>Default (0.015)</span>
                  <span>Ruangan Ramai (0.080)</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Turunkan nilai jika suara pembicara lembut di ruangan tenang;
                  naikkan bila aula bergema atau banyak kebisingan latar.
                </p>
              </div>

              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="vad-silence"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Jeda Hening (ms)
                    </label>
                    <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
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
                    className="mt-3 w-full cursor-pointer accent-[#c96a22]"
                  />
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Default:{" "}
                    <strong className="text-zinc-700 dark:text-zinc-200">
                      900 ms
                    </strong>
                    . Semakin kecil, teks muncul lebih cepat setelah pembicara
                    berhenti; naikkan ke 1100–1300 ms untuk ceramah pelan di
                    mimbar.
                  </p>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="vad-max-chunk"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Maks Durasi Segmen (ms)
                    </label>
                    <span className="font-mono-code rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 tabular-nums">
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
                    className="mt-3 w-full cursor-pointer accent-[#c96a22]"
                  />
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Default:{" "}
                    <strong className="text-zinc-700 dark:text-zinc-200">
                      7000 ms
                    </strong>{" "}
                    (7 detik). Jika pembicara berbicara terus-menerus tanpa
                    jeda, audio otomatis dipotong dan dikirim setiap durasi ini.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Clean Bottom Save Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span
              className={`h-2 w-2 rounded-full ${
                hasDirtyChanges ? "bg-[#c96a22]" : "bg-emerald-500"
              }`}
            />
            <span>
              {hasDirtyChanges
                ? "Ada perubahan yang belum disimpan."
                : "Semua pengaturan sudah tersimpan."}
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white disabled:opacity-60 cursor-pointer sm:text-sm"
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
