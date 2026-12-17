import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, transcriptSegments } from "@/db/schema";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ code: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { code } = await context.params;
    const normalizedCode = decodeURIComponent(code).trim().toUpperCase();

    if (!normalizedCode) {
      return NextResponse.json(
        { error: "Kode ruang tidak valid." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [session] = await db
      .select()
      .from(sessions)
      .where(sql`UPPER(TRIM(${sessions.roomCode})) = ${normalizedCode}`)
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Ruang sesi dengan kode tersebut tidak ditemukan." },
        { status: 404 }
      );
    }

    const segments = await db
      .select()
      .from(transcriptSegments)
      .where(eq(transcriptSegments.sessionId, session.id))
      .orderBy(asc(transcriptSegments.seq));

    return NextResponse.json({ session, segments });
  } catch (error) {
    console.error("GET /api/rooms/[code] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat ruang sesi.",
      },
      { status: 500 }
    );
  }
}
