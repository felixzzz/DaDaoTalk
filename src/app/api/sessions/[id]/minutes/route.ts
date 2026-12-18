import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import {
  glossaryTerms,
  meetingMinutes,
  sessions,
  transcriptSegments,
} from "@/db/schema";
import { getAIProvider } from "@/lib/ai";
import type {
  AIProvider,
  BilingualMinutesResult,
  GenerateMinutesSegment,
  GlossaryItemForPrompt,
} from "@/lib/ai/types";
import { buildMinutesMarkdown } from "@/lib/export/markdown";
import { invalidateSessionCache } from "@/lib/cache";
import { createId } from "@/lib/id";
import { emitSessionStatus } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const LONG_SESSION_THRESHOLD = 120;
const LONG_SESSION_BATCH_SIZE = 100;

const bilingualItemSchema = z.object({
  id: z.string().trim(),
  zhTw: z.string().trim(),
});

const actionItemSchema = z.object({
  taskId: z.string().trim(),
  taskZhTw: z.string().trim(),
  pic: z.string().trim().optional().default("-"),
  deadline: z.string().trim().optional().default("-"),
});

const patchMinutesSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Judul notulensi tidak boleh kosong.")
    .max(200, "Judul notulensi maksimal 200 karakter.")
    .optional(),
  summaryId: z.string().trim(),
  summaryZhTw: z.string().trim(),
  keyPoints: z.array(bilingualItemSchema),
  decisions: z.array(bilingualItemSchema),
  actionItems: z.array(actionItemSchema),
});

function buildSynthesisSegmentsFromBatches(
  batchResults: Array<{
    result: BilingualMinutesResult;
    startedAt: string;
  }>
): GenerateMinutesSegment[] {
  const synthSegments: GenerateMinutesSegment[] = [];
  let seq = 1;
  const totalBatches = batchResults.length;

  for (let i = 0; i < totalBatches; i++) {
    const { result, startedAt } = batchResults[i];
    const partLabelId = `Bagian ${i + 1}/${totalBatches}`;
    const partLabelZh = `第 ${i + 1}/${totalBatches} 部分`;

    if (result.summaryId || result.summaryZhTw) {
      synthSegments.push({
        seq: seq++,
        textId: `[Ringkasan ${partLabelId}] ${result.summaryId}`,
        textZhTw: `[${partLabelZh}摘要] ${result.summaryZhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }

    for (const kp of result.keyPoints) {
      synthSegments.push({
        seq: seq++,
        textId: `[Poin Utama ${partLabelId}] ${kp.id}`,
        textZhTw: `[${partLabelZh}重點] ${kp.zhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }

    for (const dec of result.decisions) {
      synthSegments.push({
        seq: seq++,
        textId: `[Keputusan ${partLabelId}] ${dec.id}`,
        textZhTw: `[${partLabelZh}決議] ${dec.zhTw}`,
        pinyin: "",
        createdAt: startedAt,
      });
    }

    for (const act of result.actionItems) {
      synthSegments.push({
        seq: seq++,
        textId: `[Tindak Lanjut ${partLabelId}] ${act.taskId} (PIC: ${act.pic || "-"}, Tenggat: ${act.deadline || "-"})`,
        textZhTw: `[${partLabelZh}待辦] ${act.taskZhTw}（負責人：${act.pic || "-"}，期限：${act.deadline || "-"}）`,
        pinyin: "",
        createdAt: startedAt,
      });
    }
  }

  return synthSegments;
}

async function generateMinutesWithChunking(params: {
  provider: AIProvider;
  title: string;
  mode: "meeting" | "mimbar";
  contextNotes: string;
  segments: GenerateMinutesSegment[];
  glossary: GlossaryItemForPrompt[];
}): Promise<BilingualMinutesResult> {
  const { provider, title, mode, contextNotes, segments, glossary } = params;

  if (segments.length <= LONG_SESSION_THRESHOLD) {
    return provider.generateMinutes({
      title,
      mode,
      contextNotes,
      segments,
      glossary,
    });
  }

  const batches: GenerateMinutesSegment[][] = [];
  for (let i = 0; i < segments.length; i += LONG_SESSION_BATCH_SIZE) {
    batches.push(segments.slice(i, i + LONG_SESSION_BATCH_SIZE));
  }

  const batchResults: Array<{
    result: BilingualMinutesResult;
    startedAt: string;
  }> = [];

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const result = await provider.generateMinutes({
      title: `${title} (Bagian ${i + 1}/${batches.length})`,
      mode,
      contextNotes,
      segments: batch,
      glossary,
    });
    batchResults.push({
      result,
      startedAt: batch[0]?.createdAt ?? new Date().toISOString(),
    });
  }

  const synthesisSegments = buildSynthesisSegmentsFromBatches(batchResults);
  const synthesisContext = [
    contextNotes.trim(),
    `Catatan sintesis: Gabungkan ringkasan dari ${batches.length} bagian sesi panjang (${segments.length} segmen) menjadi satu notulensi dwibahasa yang utuh, terstruktur, dan tanpa duplikasi.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return provider.generateMinutes({
    title,
    mode,
    contextNotes: synthesisContext,
    segments: synthesisSegments,
    glossary,
  });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const [session] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const [minutes] = await db
      .select()
      .from(meetingMinutes)
      .where(eq(meetingMinutes.sessionId, id))
      .limit(1);

    return NextResponse.json({ minutes: minutes ?? null });
  } catch (error) {
    console.error("GET /api/sessions/[id]/minutes error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat notulensi sesi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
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

    const [segments, activeGlossary] = await Promise.all([
      db
        .select()
        .from(transcriptSegments)
        .where(eq(transcriptSegments.sessionId, id))
        .orderBy(asc(transcriptSegments.seq)),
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
    ]);

    if (segments.length === 0) {
      return NextResponse.json(
        {
          error:
            "Belum ada segmen transkrip untuk dibuatkan notulensi. Rekam atau uji terjemahan terlebih dahulu.",
        },
        { status: 400 }
      );
    }

    const provider = await getAIProvider();
    const generated = await generateMinutesWithChunking({
      provider,
      title: session.title,
      mode: session.mode,
      contextNotes: session.contextNotes,
      segments: segments.map((seg) => ({
        seq: seg.seq,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
        speakerLabel: seg.speakerLabel,
        createdAt: seg.createdAt.toISOString(),
      })),
      glossary: activeGlossary,
    });

    const rawMarkdown = buildMinutesMarkdown({
      title: session.title,
      roomCode: session.roomCode,
      mode: session.mode,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      contextNotes: session.contextNotes,
      summaryId: generated.summaryId,
      summaryZhTw: generated.summaryZhTw,
      keyPoints: generated.keyPoints,
      decisions: generated.decisions,
      actionItems: generated.actionItems,
      segments: segments.map((seg) => ({
        seq: seg.seq,
        detectedLang: seg.detectedLang,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
        speakerLabel: seg.speakerLabel,
        createdAt: seg.createdAt,
      })),
    });

    const now = new Date();
    const [saved] = await db
      .insert(meetingMinutes)
      .values({
        id: createId("min"),
        sessionId: id,
        summaryId: generated.summaryId,
        summaryZhTw: generated.summaryZhTw,
        keyPoints: generated.keyPoints,
        decisions: generated.decisions,
        actionItems: generated.actionItems,
        rawMarkdown,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: meetingMinutes.sessionId,
        set: {
          summaryId: generated.summaryId,
          summaryZhTw: generated.summaryZhTw,
          keyPoints: generated.keyPoints,
          decisions: generated.decisions,
          actionItems: generated.actionItems,
          rawMarkdown,
          updatedAt: now,
        },
      })
      .returning();

    return NextResponse.json({ minutes: saved });
  } catch (error) {
    console.error("POST /api/sessions/[id]/minutes error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat notulensi dwibahasa.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchMinutesSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Format data notulensi tidak valid.",
        },
        { status: 400 }
      );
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

    let activeSession = session;
    if (
      parsed.data.title !== undefined &&
      parsed.data.title !== session.title
    ) {
      const [updatedSession] = await db
        .update(sessions)
        .set({ title: parsed.data.title })
        .where(eq(sessions.id, id))
        .returning();

      if (updatedSession) {
        activeSession = updatedSession;
        invalidateSessionCache(id);
        emitSessionStatus(id, {
          status: updatedSession.status,
          mode: updatedSession.mode,
          direction: updatedSession.direction,
          title: updatedSession.title,
          contextNotes: updatedSession.contextNotes,
          endedAt: updatedSession.endedAt,
        });
      }
    }

    const segments = await db
      .select()
      .from(transcriptSegments)
      .where(eq(transcriptSegments.sessionId, id))
      .orderBy(asc(transcriptSegments.seq));

    const keyPoints = parsed.data.keyPoints.filter(
      (item) => item.id || item.zhTw
    );
    const decisions = parsed.data.decisions.filter(
      (item) => item.id || item.zhTw
    );
    const actionItems = parsed.data.actionItems
      .filter((item) => item.taskId || item.taskZhTw)
      .map((item) => ({
        taskId: item.taskId,
        taskZhTw: item.taskZhTw,
        pic: item.pic || "-",
        deadline: item.deadline || "-",
      }));

    const rawMarkdown = buildMinutesMarkdown({
      title: activeSession.title,
      roomCode: activeSession.roomCode,
      mode: activeSession.mode,
      createdAt: activeSession.createdAt,
      endedAt: activeSession.endedAt,
      contextNotes: activeSession.contextNotes,
      summaryId: parsed.data.summaryId,
      summaryZhTw: parsed.data.summaryZhTw,
      keyPoints,
      decisions,
      actionItems,
      segments: segments.map((seg) => ({
        seq: seg.seq,
        detectedLang: seg.detectedLang,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
        speakerLabel: seg.speakerLabel,
        createdAt: seg.createdAt,
      })),
    });

    const now = new Date();
    const [saved] = await db
      .insert(meetingMinutes)
      .values({
        id: createId("min"),
        sessionId: id,
        summaryId: parsed.data.summaryId,
        summaryZhTw: parsed.data.summaryZhTw,
        keyPoints,
        decisions,
        actionItems,
        rawMarkdown,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: meetingMinutes.sessionId,
        set: {
          summaryId: parsed.data.summaryId,
          summaryZhTw: parsed.data.summaryZhTw,
          keyPoints,
          decisions,
          actionItems,
          rawMarkdown,
          updatedAt: now,
        },
      })
      .returning();

    return NextResponse.json({ minutes: saved, session: activeSession });
  } catch (error) {
    console.error("PATCH /api/sessions/[id]/minutes error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menyimpan perubahan notulensi.",
      },
      { status: 500 }
    );
  }
}
