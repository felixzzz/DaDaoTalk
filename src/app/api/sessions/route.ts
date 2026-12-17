import { NextRequest, NextResponse } from "next/server";
import { count, desc } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  meetingMinutes,
  sessions,
  transcriptSegments,
} from "@/db/schema";
import { createId, createRoomCode } from "@/lib/id";

export const dynamic = "force-dynamic";

const createSessionSchema = z.object({
  title: z
    .string({ required_error: "Judul sesi wajib diisi." })
    .trim()
    .min(1, "Judul sesi tidak boleh kosong.")
    .max(200, "Judul sesi maksimal 200 karakter."),
  mode: z.enum(["meeting", "mimbar"]).optional().default("meeting"),
  direction: z
    .enum(["auto", "id-to-zh", "zh-to-id"])
    .optional()
    .default("auto"),
  contextNotes: z
    .string()
    .max(4000, "Catatan konteks maksimal 4000 karakter.")
    .optional()
    .default(""),
});

export async function GET() {
  try {
    const db = getDb();

    const [allSessions, segmentCounts, allMinutes] = await Promise.all([
      db.select().from(sessions).orderBy(desc(sessions.createdAt)),
      db
        .select({
          sessionId: transcriptSegments.sessionId,
          count: count(),
        })
        .from(transcriptSegments)
        .groupBy(transcriptSegments.sessionId),
      db
        .select({ sessionId: meetingMinutes.sessionId })
        .from(meetingMinutes),
    ]);

    const countMap = new Map<string, number>(
      segmentCounts.map((row) => [row.sessionId, Number(row.count)])
    );
    const minutesSet = new Set<string>(
      allMinutes.map((row) => row.sessionId)
    );

    const enriched = allSessions.map((s) => ({
      ...s,
      segmentCount: countMap.get(s.id) ?? 0,
      hasMinutes: minutesSet.has(s.id),
    }));

    return NextResponse.json({ sessions: enriched });
  } catch (error) {
    console.error("GET /api/sessions error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar sesi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = createSessionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data sesi tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = createId("ses");

    // Retry roomCode generation in the rare case of a unique collision
    let created = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const roomCode = createRoomCode();
      try {
        const [inserted] = await db
          .insert(sessions)
          .values({
            id,
            roomCode,
            title: parsed.data.title,
            mode: parsed.data.mode,
            direction: parsed.data.direction,
            status: "live",
            contextNotes: parsed.data.contextNotes.trim(),
          })
          .returning();
        created = inserted;
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (attempt === 4 || !msg.toLowerCase().includes("unique")) {
          throw err;
        }
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Gagal menghasilkan kode ruang unik. Silakan coba lagi." },
        { status: 500 }
      );
    }

    return NextResponse.json({ session: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/sessions error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat sesi baru.",
      },
      { status: 500 }
    );
  }
}
