import { NextResponse } from "next/server";
import { getCachedActiveGlossary } from "@/lib/cache";
import { getAppConfig } from "@/lib/settings";
import { ELEVENLABS_REALTIME_MODEL } from "@/lib/stt/elevenlabs-realtime";
import {
  ElevenLabsSttProvider,
  MAX_REALTIME_KEYTERMS_TOTAL_CHARS,
  buildElevenLabsKeyterms,
} from "@/lib/stt/elevenlabs-stt";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST() {
  try {
    const [config, glossary] = await Promise.all([
      getAppConfig(),
      getCachedActiveGlossary(),
    ]);

    const hasKey = Boolean(
      config.elevenlabsApiKey?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
    );
    if (!hasKey) {
      return NextResponse.json(
        {
          error:
            "ElevenLabs API Key belum dikonfigurasi. Silakan isi di Pengaturan atau .env.local.",
        },
        { status: 400 }
      );
    }

    const stt = new ElevenLabsSttProvider({
      apiKey: config.elevenlabsApiKey,
      model: ELEVENLABS_REALTIME_MODEL,
    });
    const { token } = await stt.createRealtimeToken();

    return NextResponse.json({
      token,
      model: ELEVENLABS_REALTIME_MODEL,
      keyterms: buildElevenLabsKeyterms(glossary, {
        maxTotalChars: MAX_REALTIME_KEYTERMS_TOTAL_CHARS,
      }),
    });
  } catch (error) {
    console.error("POST /api/stt/elevenlabs/token error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat single-use token ElevenLabs.",
      },
      { status: 500 }
    );
  }
}
