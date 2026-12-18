import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAIProvider } from "@/lib/ai";
import { getCachedActiveGlossary } from "@/lib/cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const translateRequestSchema = z.object({
  sttTranscript: z.string().trim().min(1).max(4000),
  sttDetectedLang: z.string().trim().optional(),
  sttSpeakerHint: z.string().trim().optional(),
  direction: z.enum(["auto", "id-to-zh", "zh-to-id"]).optional().default("auto"),
});

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = await request.json().catch(() => null);
    const parsed = translateRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Payload terjemahan tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const [activeGlossary, provider] = await Promise.all([
      getCachedActiveGlossary(),
      getAIProvider(),
    ]);

    const result = await provider.transcribeAndTranslate({
      sttTranscript: parsed.data.sttTranscript,
      sttDetectedLang: parsed.data.sttDetectedLang,
      sttSpeakerHint: parsed.data.sttSpeakerHint,
      direction: parsed.data.direction,
      mode: "meeting",
      glossary: activeGlossary,
      recentSegments: [],
      includePinyin: true,
    });

    return NextResponse.json({
      isSpeech: result.isSpeech,
      detectedLang: result.detectedLang,
      textId: result.textId,
      textZhTw: result.textZhTw,
      pinyin: result.pinyin,
      provider: provider.name,
      model: provider.model,
      latencyMs: Date.now() - startedAt,
    });
  } catch (error) {
    console.error("POST /api/stt/elevenlabs/translate error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menerjemahkan hasil transkrip.",
      },
      { status: 500 }
    );
  }
}
