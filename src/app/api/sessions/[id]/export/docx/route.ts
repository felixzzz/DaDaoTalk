import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  meetingMinutes,
  sessions,
  transcriptSegments,
} from "@/db/schema";
import { buildMinutesDocxBuffer } from "@/lib/export/docx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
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

    const [segments, minutesRows] = await Promise.all([
      db
        .select()
        .from(transcriptSegments)
        .where(eq(transcriptSegments.sessionId, id))
        .orderBy(asc(transcriptSegments.seq)),
      db
        .select()
        .from(meetingMinutes)
        .where(eq(meetingMinutes.sessionId, id))
        .limit(1),
    ]);

    const minutes = minutesRows[0] ?? null;

    const buffer = await buildMinutesDocxBuffer({
      title: session.title,
      roomCode: session.roomCode,
      mode: session.mode,
      createdAt: session.createdAt,
      endedAt: session.endedAt,
      contextNotes: session.contextNotes,
      summaryId: minutes?.summaryId ?? "",
      summaryZhTw: minutes?.summaryZhTw ?? "",
      keyPoints: minutes?.keyPoints ?? [],
      decisions: minutes?.decisions ?? [],
      actionItems: minutes?.actionItems ?? [],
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

    const safeRoomCode = session.roomCode.replace(/[^A-Za-z0-9_-]/g, "");
    const filename = `notulensi-${safeRoomCode || session.id}.docx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/sessions/[id]/export/docx error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mengekspor dokumen Word (.docx).",
      },
      { status: 500 }
    );
  }
}
