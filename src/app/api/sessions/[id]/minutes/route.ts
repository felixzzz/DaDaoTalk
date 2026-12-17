import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import {
  glossaryTerms,
  meetingMinutes,
  sessions,
  transcriptSegments,
} from "@/db/schema";
import { getAIProvider } from "@/lib/ai";
import { buildMinutesMarkdown } from "@/lib/export/markdown";
import { createId } from "@/lib/id";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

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
    const generated = await provider.generateMinutes({
      title: session.title,
      mode: session.mode,
      contextNotes: session.contextNotes,
      segments: segments.map((seg) => ({
        seq: seg.seq,
        textId: seg.textId,
        textZhTw: seg.textZhTw,
        pinyin: seg.pinyin,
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
