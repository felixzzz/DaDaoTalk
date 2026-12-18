import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { transcriptSegments } from "@/db/schema";
import { emitSegmentDeleted, emitSegmentUpdated } from "@/lib/realtime";

export const dynamic = "force-dynamic";

const updateSegmentSchema = z
  .object({
    textId: z.string().trim().max(5000).optional(),
    textZhTw: z.string().trim().max(5000).optional(),
    pinyin: z.string().trim().max(5000).optional(),
    speakerId: z.string().trim().max(100).optional(),
    speakerLabel: z.string().trim().max(100).optional(),
  })
  .refine(
    (data) =>
      data.textId !== undefined ||
      data.textZhTw !== undefined ||
      data.pinyin !== undefined ||
      data.speakerId !== undefined ||
      data.speakerLabel !== undefined,
    { message: "Minimal satu kolom segmen harus diisi untuk pembaruan." }
  );

type RouteContext = { params: Promise<{ id: string; segmentId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id, segmentId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateSegmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pembaruan segmen tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const updateValues: Partial<typeof transcriptSegments.$inferInsert> = {};
    if (parsed.data.textId !== undefined) {
      updateValues.textId = parsed.data.textId;
    }
    if (parsed.data.textZhTw !== undefined) {
      updateValues.textZhTw = parsed.data.textZhTw;
    }
    if (parsed.data.pinyin !== undefined) {
      updateValues.pinyin = parsed.data.pinyin;
    }
    if (parsed.data.speakerId !== undefined) {
      updateValues.speakerId = parsed.data.speakerId;
    }
    if (parsed.data.speakerLabel !== undefined) {
      updateValues.speakerLabel = parsed.data.speakerLabel;
    }

    const [updated] = await db
      .update(transcriptSegments)
      .set(updateValues)
      .where(
        and(
          eq(transcriptSegments.id, segmentId),
          eq(transcriptSegments.sessionId, id)
        )
      )
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Segmen transkrip tidak ditemukan." },
        { status: 404 }
      );
    }

    emitSegmentUpdated(id, updated);

    return NextResponse.json({ segment: updated });
  } catch (error) {
    console.error("PATCH /api/sessions/[id]/segments/[segmentId] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memperbarui segmen transkrip.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id, segmentId } = await context.params;
    const db = getDb();

    const [deleted] = await db
      .delete(transcriptSegments)
      .where(
        and(
          eq(transcriptSegments.id, segmentId),
          eq(transcriptSegments.sessionId, id)
        )
      )
      .returning({ id: transcriptSegments.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Segmen transkrip tidak ditemukan." },
        { status: 404 }
      );
    }

    emitSegmentDeleted(id, deleted.id);

    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error(
      "DELETE /api/sessions/[id]/segments/[segmentId] error:",
      error
    );
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menghapus segmen transkrip.",
      },
      { status: 500 }
    );
  }
}
