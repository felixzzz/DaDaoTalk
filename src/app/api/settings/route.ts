import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAIProvider } from "@/lib/ai";
import {
  getAppConfig,
  getPublicAppConfig,
  updateAppConfig,
  type AppConfig,
} from "@/lib/settings";
import { ELEVENLABS_REALTIME_MODELS } from "@/lib/stt/elevenlabs-realtime";
import { ElevenLabsSttProvider } from "@/lib/stt/elevenlabs-stt";
import {
  GoogleChirpSttProvider,
  parseGoogleServiceAccountJson,
} from "@/lib/stt/google-chirp-stt";
import { GroqWhisperSttProvider } from "@/lib/stt/groq-whisper-stt";
import { DEFAULT_GEMINI_LIVE_MODEL } from "@/lib/stt/gemini-live";
import { testGeminiLiveConnection } from "@/lib/stt/gemini-live-server";

export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  aiProvider: z.enum(["gemini", "openrouter", "nvidia"]).optional(),
  geminiApiKey: z.string().trim().optional(),
  geminiModel: z.string().trim().min(1, "Model Gemini tidak boleh kosong.").optional(),
  openrouterApiKey: z.string().trim().optional(),
  openrouterModel: z
    .string()
    .trim()
    .min(1, "Model OpenRouter tidak boleh kosong.")
    .optional(),
  nvidiaApiKey: z.string().trim().optional(),
  nvidiaModel: z
    .string()
    .trim()
    .min(1, "Model NVIDIA tidak boleh kosong.")
    .optional(),
  sttProvider: z
    .enum([
      "ai_provider",
      "elevenlabs",
      "elevenlabs_wss",
      "google_chirp_http",
      "google_chirp_grpc",
      "groq_whisper",
      "gemini_live",
    ])
    .optional(),
  elevenlabsApiKey: z.string().trim().optional(),
  elevenlabsModel: z
    .string()
    .trim()
    .min(1, "Model ElevenLabs tidak boleh kosong.")
    .optional(),
  elevenlabsRealtimeModel: z.enum(ELEVENLABS_REALTIME_MODELS).optional(),
  elevenlabsUseKeyterms: z.boolean().optional(),
  googleCloudProjectId: z.string().trim().optional(),
  googleCloudLocation: z
    .string()
    .trim()
    .min(1, "Region Google Cloud tidak boleh kosong.")
    .optional(),
  googleCloudModel: z
    .string()
    .trim()
    .min(1, "Model Google Chirp tidak boleh kosong.")
    .optional(),
  googleCloudCredentialsJson: z.string().trim().optional(),
  googleChirpGrpcProxyUrl: z
    .string()
    .trim()
    .min(1, "URL Proxy WS gRPC tidak boleh kosong.")
    .optional(),
  googleChirpUsePhraseSet: z.boolean().optional(),
  groqApiKey: z.string().trim().optional(),
  groqModel: z
    .string()
    .trim()
    .min(1, "Model Groq Whisper tidak boleh kosong.")
    .optional(),
  geminiLiveModel: z
    .string()
    .trim()
    .min(1, "Model Gemini Live tidak boleh kosong.")
    .optional(),
  sttAutoSleepEnabled: z.boolean().optional(),
  sttAutoSleepSecs: z.coerce
    .number()
    .int("Durasi Auto-Sleep harus berupa angka bulat.")
    .min(3, "Auto-Sleep minimal 3 detik.")
    .max(60, "Auto-Sleep maksimal 60 detik.")
    .optional(),
  vadSilenceMs: z.coerce
    .number()
    .int("Jeda hening harus berupa angka bulat.")
    .min(300, "Jeda hening minimal 300 ms.")
    .max(5000, "Jeda hening maksimal 5000 ms.")
    .optional(),
  vadMaxChunkMs: z.coerce
    .number()
    .int("Durasi segmen maksimal harus berupa angka bulat.")
    .min(2000, "Durasi segmen maksimal minimal 2000 ms.")
    .max(30000, "Durasi segmen maksimal maksimal 30000 ms.")
    .optional(),
  vadRmsThreshold: z.coerce
    .number()
    .min(0.002, "Ambang batas suara (VAD RMS) minimal 0.002.")
    .max(0.15, "Ambang batas suara (VAD RMS) maksimal 0.15.")
    .optional(),
});

const testSettingsSchema = z.object({
  action: z.enum([
    "test",
    "test_stt",
    "test_google_chirp",
    "test_groq",
    "test_gemini_live",
  ]),
  aiProvider: z.enum(["gemini", "openrouter", "nvidia"]).optional(),
  geminiApiKey: z.string().trim().optional(),
  geminiModel: z.string().trim().optional(),
  geminiLiveModel: z.string().trim().optional(),
  openrouterApiKey: z.string().trim().optional(),
  openrouterModel: z.string().trim().optional(),
  nvidiaApiKey: z.string().trim().optional(),
  nvidiaModel: z.string().trim().optional(),
  elevenlabsApiKey: z.string().trim().optional(),
  elevenlabsModel: z.string().trim().optional(),
  googleCloudProjectId: z.string().trim().optional(),
  googleCloudLocation: z.string().trim().optional(),
  googleCloudModel: z.string().trim().optional(),
  googleCloudCredentialsJson: z.string().trim().optional(),
  googleChirpGrpcProxyUrl: z.string().trim().optional(),
  groqApiKey: z.string().trim().optional(),
  groqModel: z.string().trim().optional(),
});

export async function GET() {
  try {
    const config = await getPublicAppConfig();
    return NextResponse.json(config);
  } catch (error) {
    console.error("GET /api/settings error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat pengaturan aplikasi.",
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = updateSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pengaturan tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const patch: Partial<AppConfig> = {};
    if (parsed.data.aiProvider !== undefined) {
      patch.aiProvider = parsed.data.aiProvider;
    }
    if (parsed.data.geminiApiKey !== undefined && parsed.data.geminiApiKey !== "") {
      patch.geminiApiKey = parsed.data.geminiApiKey;
    }
    if (parsed.data.geminiModel !== undefined) {
      patch.geminiModel = parsed.data.geminiModel;
    }
    if (
      parsed.data.openrouterApiKey !== undefined &&
      parsed.data.openrouterApiKey !== ""
    ) {
      patch.openrouterApiKey = parsed.data.openrouterApiKey;
    }
    if (parsed.data.openrouterModel !== undefined) {
      patch.openrouterModel = parsed.data.openrouterModel;
    }
    if (parsed.data.nvidiaApiKey !== undefined && parsed.data.nvidiaApiKey !== "") {
      patch.nvidiaApiKey = parsed.data.nvidiaApiKey;
    }
    if (parsed.data.nvidiaModel !== undefined) {
      patch.nvidiaModel = parsed.data.nvidiaModel;
    }
    if (parsed.data.sttProvider !== undefined) {
      patch.sttProvider = parsed.data.sttProvider;
    }
    if (
      parsed.data.elevenlabsApiKey !== undefined &&
      parsed.data.elevenlabsApiKey !== ""
    ) {
      patch.elevenlabsApiKey = parsed.data.elevenlabsApiKey;
    }
    if (parsed.data.elevenlabsModel !== undefined) {
      patch.elevenlabsModel = parsed.data.elevenlabsModel;
    }
    if (parsed.data.elevenlabsRealtimeModel !== undefined) {
      patch.elevenlabsRealtimeModel = parsed.data.elevenlabsRealtimeModel;
    }
    if (parsed.data.elevenlabsUseKeyterms !== undefined) {
      patch.elevenlabsUseKeyterms = parsed.data.elevenlabsUseKeyterms;
    }
    if (parsed.data.googleCloudProjectId !== undefined) {
      patch.googleCloudProjectId = parsed.data.googleCloudProjectId;
    }
    if (parsed.data.googleCloudLocation !== undefined) {
      patch.googleCloudLocation = parsed.data.googleCloudLocation;
    }
    if (parsed.data.googleCloudModel !== undefined) {
      patch.googleCloudModel = parsed.data.googleCloudModel;
    }
    if (
      parsed.data.googleCloudCredentialsJson !== undefined &&
      parsed.data.googleCloudCredentialsJson !== ""
    ) {
      const parsedCreds = parseGoogleServiceAccountJson(
        parsed.data.googleCloudCredentialsJson
      );
      patch.googleCloudCredentialsJson = parsed.data.googleCloudCredentialsJson;
      if (!patch.googleCloudProjectId && parsedCreds.project_id) {
        patch.googleCloudProjectId = parsedCreds.project_id;
      }
    }
    if (parsed.data.googleChirpGrpcProxyUrl !== undefined) {
      patch.googleChirpGrpcProxyUrl = parsed.data.googleChirpGrpcProxyUrl;
    }
    if (parsed.data.googleChirpUsePhraseSet !== undefined) {
      patch.googleChirpUsePhraseSet = parsed.data.googleChirpUsePhraseSet;
    }
    if (parsed.data.groqApiKey !== undefined && parsed.data.groqApiKey !== "") {
      patch.groqApiKey = parsed.data.groqApiKey;
    }
    if (parsed.data.groqModel !== undefined) {
      patch.groqModel = parsed.data.groqModel;
    }
    if (parsed.data.geminiLiveModel !== undefined) {
      patch.geminiLiveModel = parsed.data.geminiLiveModel;
    }
    if (parsed.data.sttAutoSleepEnabled !== undefined) {
      patch.sttAutoSleepEnabled = parsed.data.sttAutoSleepEnabled;
    }
    if (parsed.data.sttAutoSleepSecs !== undefined) {
      patch.sttAutoSleepSecs = parsed.data.sttAutoSleepSecs;
    }
    if (parsed.data.vadSilenceMs !== undefined) {
      patch.vadSilenceMs = parsed.data.vadSilenceMs;
    }
    if (parsed.data.vadMaxChunkMs !== undefined) {
      patch.vadMaxChunkMs = parsed.data.vadMaxChunkMs;
    }
    if (parsed.data.vadRmsThreshold !== undefined) {
      patch.vadRmsThreshold = parsed.data.vadRmsThreshold;
    }

    const updated = await updateAppConfig(patch);
    return NextResponse.json(updated);
  } catch (error) {
    console.error("PUT /api/settings error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan pengaturan aplikasi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = testSettingsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Permintaan uji koneksi AI tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    if (parsed.data.action === "test_stt") {
      const currentConfig = await getAppConfig();
      const apiKey =
        parsed.data.elevenlabsApiKey || currentConfig.elevenlabsApiKey || "";
      const model =
        parsed.data.elevenlabsModel || currentConfig.elevenlabsModel || "scribe_v3";
      const stt = new ElevenLabsSttProvider({ apiKey, model });
      const result = await stt.testConnection();
      return NextResponse.json(result);
    }

    if (parsed.data.action === "test_groq") {
      const currentConfig = await getAppConfig();
      const apiKey = parsed.data.groqApiKey || currentConfig.groqApiKey || "";
      const model =
        parsed.data.groqModel ||
        currentConfig.groqModel ||
        "whisper-large-v3-turbo";
      const groq = new GroqWhisperSttProvider({ apiKey, model });
      const result = await groq.testConnection();
      return NextResponse.json(result);
    }

    if (parsed.data.action === "test_gemini_live") {
      const currentConfig = await getAppConfig();
      const apiKey =
        parsed.data.geminiApiKey || currentConfig.geminiApiKey || "";
      const model =
        parsed.data.geminiLiveModel ||
        currentConfig.geminiLiveModel ||
        DEFAULT_GEMINI_LIVE_MODEL;
      const result = await testGeminiLiveConnection({ apiKey, model });
      return NextResponse.json(result);
    }

    if (parsed.data.action === "test_google_chirp") {
      const currentConfig = await getAppConfig();
      const credentialsJson =
        parsed.data.googleCloudCredentialsJson ||
        currentConfig.googleCloudCredentialsJson ||
        "";
      const projectId =
        parsed.data.googleCloudProjectId ||
        currentConfig.googleCloudProjectId ||
        "";
      const location =
        parsed.data.googleCloudLocation ||
        currentConfig.googleCloudLocation ||
        "asia-southeast1";
      const model =
        parsed.data.googleCloudModel ||
        currentConfig.googleCloudModel ||
        "chirp_2";
      const proxyUrl =
        parsed.data.googleChirpGrpcProxyUrl ||
        currentConfig.googleChirpGrpcProxyUrl ||
        "ws://localhost:3001";

      const chirp = new GoogleChirpSttProvider({
        projectId,
        location,
        model,
        credentialsJson,
      });
      const result = await chirp.testConnection();

      let proxyOk = false;
      let proxyMessage = "";
      try {
        const httpBase = proxyUrl
          .trim()
          .replace(/^wss:\/\//i, "https://")
          .replace(/^ws:\/\//i, "http://");
        const healthUrl = new URL("/health", httpBase).toString();
        const healthRes = await fetch(healthUrl, {
          signal: AbortSignal.timeout(2500),
          cache: "no-store",
        });
        proxyOk = healthRes.ok;
        proxyMessage = healthRes.ok
          ? `Proxy gRPC aktif di ${proxyUrl}.`
          : `Proxy gRPC merespons HTTP ${healthRes.status}.`;
      } catch {
        proxyOk = false;
        proxyMessage = `Proxy gRPC belum berjalan di ${proxyUrl} (jalankan \`pnpm dev:grpc\` untuk mode gRPC streaming).`;
      }

      return NextResponse.json({
        ...result,
        proxyOk,
        proxyMessage,
      });
    }

    const overrides: Partial<AppConfig> = {};
    if (parsed.data.aiProvider) overrides.aiProvider = parsed.data.aiProvider;
    if (parsed.data.geminiApiKey) overrides.geminiApiKey = parsed.data.geminiApiKey;
    if (parsed.data.geminiModel) overrides.geminiModel = parsed.data.geminiModel;
    if (parsed.data.openrouterApiKey) {
      overrides.openrouterApiKey = parsed.data.openrouterApiKey;
    }
    if (parsed.data.openrouterModel) {
      overrides.openrouterModel = parsed.data.openrouterModel;
    }
    if (parsed.data.nvidiaApiKey) {
      overrides.nvidiaApiKey = parsed.data.nvidiaApiKey;
    }
    if (parsed.data.nvidiaModel) {
      overrides.nvidiaModel = parsed.data.nvidiaModel;
    }

    const provider = await getAIProvider(
      Object.keys(overrides).length > 0 ? overrides : undefined
    );
    const result = await provider.testConnection();
    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/settings error:", error);
    return NextResponse.json(
      {
        ok: false,
        provider: "gemini",
        model: "",
        message:
          error instanceof Error
            ? error.message
            : "Uji koneksi AI gagal. Periksa API Key dan konfigurasi Anda.",
      },
      { status: 200 }
    );
  }
}
