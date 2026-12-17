import { NextRequest, NextResponse } from "next/server";
import { desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import {
  glossaryTerms,
  sessions,
  transcriptSegments,
  type TranslationDirection,
} from "@/db/schema";
import { getAIProvider } from "@/lib/ai";
import { createId } from "@/lib/id";
import { emitSegment } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_AUDIO_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_BASE64_LENGTH = 14 * 1024 * 1024; // ~14 MB base64 (~10 MB binary)
const MAX_SEQ_INSERT_ATTEMPTS = 3;

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === "23505" || err.cause?.code === "23505";
}

const audioJsonSchema = z
  .object({
    audioBase64: z.string().min(1).optional(),
    mimeType: z.string().trim().min(1).optional().default("audio/wav"),
    manualText: z.string().trim().max(4000).optional(),
    direction: z.enum(["auto", "id-to-zh", "zh-to-id"]).optional(),
  })
  .refine((data) => Boolean(data.audioBase64) || Boolean(data.manualText), {
    message: "Audio atau teks manual wajib disertakan.",
  });

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";

    let audioBase64: string | undefined;
    let mimeType = "audio/wav";
    let manualText: string | undefined;
    let directionOverride: TranslationDirection | undefined;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audioFile = formData.get("audio");
      const textField = formData.get("manualText");
      const directionField = formData.get("direction");
      const mimeField = formData.get("mimeType");

      if (audioFile instanceof File && audioFile.size > 0) {
        if (audioFile.size > MAX_AUDIO_FILE_BYTES) {
          return NextResponse.json(
            { error: "Ukuran file audio melebihi batas maksimal 10 MB." },
            { status: 413 }
          );
        }
        const arrayBuffer = await audioFile.arrayBuffer();
        audioBase64 = Buffer.from(arrayBuffer).toString("base64");
        mimeType =
          (typeof mimeField === "string" && mimeField.trim()) ||
          audioFile.type ||
          "audio/wav";
      }

      if (typeof textField === "string" && textField.trim().length > 0) {
        manualText = textField.trim();
      }

      if (
        typeof directionField === "string" &&
        (directionField === "auto" ||
          directionField === "id-to-zh" ||
          directionField === "zh-to-id")
      ) {
        directionOverride = directionField;
      }

      if (!audioBase64 && !manualText) {
        return NextResponse.json(
          { error: "File audio atau teks manual wajib disertakan." },
          { status: 400 }
        );
      }
    } else {
      const body = await request.json().catch(() => null);
      const parsed = audioJsonSchema.safeParse(body);

      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ??
              "Payload audio/teks tidak valid.",
            details: parsed.error.flatten(),
          },
          { status: 400 }
        );
      }

      audioBase64 = parsed.data.audioBase64;
      if (audioBase64 && audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
        return NextResponse.json(
          { error: "Ukuran payload audio melebihi batas maksimal 10 MB." },
          { status: 413 }
        );
      }
      mimeType = parsed.data.mimeType;
      manualText = parsed.data.manualText;
      directionOverride = parsed.data.direction;
    }

    const db = getDb();
    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    await ensureGlossarySeeded();

    const [activeGlossary, recentDesc] = await Promise.all([
      db
        .select({
          termId: glossaryTerms.termId,
          termZhTw: glossaryTerms.termZhTw,
          pinyin: glossaryTerms.pinyin,
          category: glossaryTerms.category,
          notes: glossaryTerms.notes,
        })
        .from(glossaryTerms)
        .where(eq(glossaryTerms.isActive, true)),
      db
        .select({
          detectedLang: transcriptSegments.detectedLang,
          textId: transcriptSegments.textId,
          textZhTw: transcriptSegments.textZhTw,
        })
        .from(transcriptSegments)
        .where(eq(transcriptSegments.sessionId, id))
        .orderBy(desc(transcriptSegments.seq))
        .limit(5),
    ]);

    const recentSegments = recentDesc.reverse();

    const provider = await getAIProvider();
    const result = await provider.transcribeAndTranslate({
      audioBase64,
      mimeType,
      manualText,
      direction: directionOverride ?? session.direction,
      mode: session.mode,
      contextNotes: session.contextNotes,
      glossary: activeGlossary,
      recentSegments,
    });

    const textId = result.textId?.trim() ?? "";
    const textZhTw = result.textZhTw?.trim() ?? "";

    if (!result.isSpeech || (!textId && !textZhTw)) {
      return NextResponse.json({ skipped: true, segment: null });
    }

    let segment: typeof transcriptSegments.$inferSelect | undefined;

    for (let attempt = 1; attempt <= MAX_SEQ_INSERT_ATTEMPTS; attempt++) {
      const [maxRow] = await db
        .select({ maxSeq: max(transcriptSegments.seq) })
        .from(transcriptSegments)
        .where(eq(transcriptSegments.sessionId, id));

      const nextSeq = (maxRow?.maxSeq ?? 0) + 1;

      try {
        const [inserted] = await db
          .insert(transcriptSegments)
          .values({
            id: createId("seg"),
            sessionId: id,
            seq: nextSeq,
            detectedLang: result.detectedLang ?? "id",
            sourceText:
              result.sourceText?.trim() || manualText || textId || textZhTw,
            textId,
            textZhTw,
            pinyin: result.pinyin?.trim() ?? "",
          })
          .returning();

        segment = inserted;
        break;
      } catch (err) {
        if (isUniqueViolationError(err) && attempt < MAX_SEQ_INSERT_ATTEMPTS) {
          continue;
        }
        throw err;
      }
    }

    if (!segment) {
      throw new Error("Gagal menyimpan segmen transkrip.");
    }

    emitSegment(id, segment);

    return NextResponse.json({ skipped: false, segment });
  } catch (error) {
    console.error("POST /api/sessions/[id]/audio error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memproses audio dan terjemahan AI.",
      },
      { status: 500 }
    );
  }
}
