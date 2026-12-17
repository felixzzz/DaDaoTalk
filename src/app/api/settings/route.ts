import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAIProvider } from "@/lib/ai";
import {
  getPublicAppConfig,
  updateAppConfig,
  type AppConfig,
} from "@/lib/settings";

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
  action: z.literal("test"),
  aiProvider: z.enum(["gemini", "openrouter", "nvidia"]).optional(),
  geminiApiKey: z.string().trim().optional(),
  geminiModel: z.string().trim().optional(),
  openrouterApiKey: z.string().trim().optional(),
  openrouterModel: z.string().trim().optional(),
  nvidiaApiKey: z.string().trim().optional(),
  nvidiaModel: z.string().trim().optional(),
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
