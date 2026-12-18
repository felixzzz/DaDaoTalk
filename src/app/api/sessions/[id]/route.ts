import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  meetingMinutes,
  sessions,
  transcriptSegments,
} from "@/db/schema";
import { invalidateSessionCache } from "@/lib/cache";
import { buildMinutesMarkdown } from "@/lib/export/markdown";
import { emitSessionStatus } from "@/lib/realtime";
import { deleteSessionRecordings } from "@/lib/recordings/store";

export const dynamic = "force-dynamic";

const updateSessionSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Judul sesi tidak boleh kosong.")
      .max(200, "Judul sesi maksimal 200 karakter.")
      .optional(),
    mode: z.enum(["meeting", "mimbar"]).optional(),
    direction: z.enum(["auto", "id-to-zh", "zh-to-id"]).optional(),
    status: z.enum(["live", "ended"]).optional(),
    contextNotes: z
      .string()
      .max(4000, "Catatan konteks maksimal 4000 karakter.")
      .optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.mode !== undefined ||
      data.direction !== undefined ||
      data.status !== undefined ||
      data.contextNotes !== undefined,
    { message: "Minimal satu kolom harus diisi untuk pembaruan." }
  );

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

    return NextResponse.json({
      session,
      segments,
      minutes: minutesRows[0] ?? null,
    });
  } catch (error) {
    console.error("GET /api/sessions/[id] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat detail sesi.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateSessionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pembaruan sesi tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const updateValues: Partial<typeof sessions.$inferInsert> = {};

    if (parsed.data.title !== undefined) {
      updateValues.title = parsed.data.title;
    }
    if (parsed.data.mode !== undefined) {
      updateValues.mode = parsed.data.mode;
    }
    if (parsed.data.direction !== undefined) {
      updateValues.direction = parsed.data.direction;
    }
    if (parsed.data.contextNotes !== undefined) {
      updateValues.contextNotes = parsed.data.contextNotes.trim();
    }
    if (parsed.data.status !== undefined) {
      updateValues.status = parsed.data.status;
      if (parsed.data.status === "ended") {
        updateValues.endedAt = new Date();
      } else if (parsed.data.status === "live") {
        updateValues.endedAt = null;
      }
    }

    const [updated] = await db
      .update(sessions)
      .set(updateValues)
      .where(eq(sessions.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    // Keep existing meeting minutes markdown in sync when session metadata changes
    if (
      parsed.data.title !== undefined ||
      parsed.data.mode !== undefined ||
      parsed.data.contextNotes !== undefined
    ) {
      const [existingMinutes] = await db
        .select()
        .from(meetingMinutes)
        .where(eq(meetingMinutes.sessionId, id))
        .limit(1);

      if (existingMinutes) {
        const segments = await db
          .select()
          .from(transcriptSegments)
          .where(eq(transcriptSegments.sessionId, id))
          .orderBy(asc(transcriptSegments.seq));

        const rawMarkdown = buildMinutesMarkdown({
          title: updated.title,
          roomCode: updated.roomCode,
          mode: updated.mode,
          createdAt: updated.createdAt,
          endedAt: updated.endedAt,
          contextNotes: updated.contextNotes,
          summaryId: existingMinutes.summaryId,
          summaryZhTw: existingMinutes.summaryZhTw,
          keyPoints: existingMinutes.keyPoints ?? [],
          decisions: existingMinutes.decisions ?? [],
          actionItems: existingMinutes.actionItems ?? [],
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

        await db
          .update(meetingMinutes)
          .set({ rawMarkdown, updatedAt: new Date() })
          .where(eq(meetingMinutes.sessionId, id));
      }
    }

    invalidateSessionCache(id);
    emitSessionStatus(id, {
      status: updated.status,
      mode: updated.mode,
      direction: updated.direction,
      title: updated.title,
      contextNotes: updated.contextNotes,
      endedAt: updated.endedAt,
    });

    return NextResponse.json({ session: updated });
  } catch (error) {
    console.error("PATCH /api/sessions/[id] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memperbarui sesi.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const [deleted] = await db
      .delete(sessions)
      .where(eq(sessions.id, id))
      .returning({ id: sessions.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    invalidateSessionCache(id);
    emitSessionStatus(id, {
      status: "ended",
      deleted: true,
    });

    try {
      await deleteSessionRecordings(id);
    } catch (err) {
      console.warn("Gagal menghapus file rekaman sesi:", err);
    }

    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error("DELETE /api/sessions/[id] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menghapus sesi.",
      },
      { status: 500 }
    );
  }
}
