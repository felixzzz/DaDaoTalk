import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchProviderModels } from "@/lib/ai";
import { getAppConfig } from "@/lib/settings";

export const dynamic = "force-dynamic";

const loadModelsSchema = z.object({
  provider: z.enum(["gemini", "openrouter", "nvidia"]),
  apiKey: z.string().trim().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loadModelsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Permintaan daftar model tidak valid.",
        },
        { status: 400 }
      );
    }

    const { provider, apiKey: overrideKey } = parsed.data;
    const config = await getAppConfig();

    let resolvedKey = overrideKey?.trim() || "";
    if (!resolvedKey) {
      if (provider === "gemini") resolvedKey = config.geminiApiKey;
      else if (provider === "openrouter") resolvedKey = config.openrouterApiKey;
      else if (provider === "nvidia") resolvedKey = config.nvidiaApiKey;
    }

    const models = await fetchProviderModels(provider, resolvedKey);
    return NextResponse.json({
      ok: true,
      provider,
      models,
    });
  } catch (error) {
    console.error("POST /api/settings/models error:", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar model dari provider.",
      },
      { status: 400 }
    );
  }
}
