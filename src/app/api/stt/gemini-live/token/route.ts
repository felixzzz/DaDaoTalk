import { NextResponse } from "next/server";
import { getCachedActiveGlossary } from "@/lib/cache";
import { getAppConfig } from "@/lib/settings";
import { DEFAULT_GEMINI_LIVE_MODEL } from "@/lib/stt/gemini-live";
import { createGeminiLiveEphemeralToken } from "@/lib/stt/gemini-live-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_GLOSSARY_HINTS = 60;

export async function POST() {
  try {
    const [config, glossary] = await Promise.all([
      getAppConfig(),
      getCachedActiveGlossary(),
    ]);

    const apiKey = (
      config.geminiApiKey?.trim() ||
      process.env.GEMINI_API_KEY?.trim() ||
      ""
    ).trim();

    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Gemini API Key belum dikonfigurasi. Silakan isi di tab AI Terjemahan atau .env.local.",
        },
        { status: 400 }
      );
    }

    const { token, expireTime } = await createGeminiLiveEphemeralToken({
      apiKey,
      expireMinutes: 10,
    });

    const seen = new Set<string>();
    const glossaryHints: string[] = [];
    for (const item of glossary) {
      if (glossaryHints.length >= MAX_GLOSSARY_HINTS) break;
      for (const candidate of [item.termId, item.termZhTw]) {
        const clean = candidate.trim().replace(/\s+/g, " ");
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        glossaryHints.push(clean);
        if (glossaryHints.length >= MAX_GLOSSARY_HINTS) break;
      }
    }

    return NextResponse.json({
      token,
      expireTime,
      model: config.geminiLiveModel || DEFAULT_GEMINI_LIVE_MODEL,
      glossaryHints,
    });
  } catch (error) {
    console.error("POST /api/stt/gemini-live/token error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat ephemeral token Gemini Live.",
      },
      { status: 500 }
    );
  }
}
