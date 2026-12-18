import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCachedSession } from "@/lib/cache";
import { createRecording, listRecordings } from "@/lib/recordings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const createRecordingSchema = z.object({
  mimeType: z
    .string()
    .trim()
    .min(1, "Tipe MIME rekaman wajib diisi."),
  source: z.enum(["companion", "studio"]).optional().default("companion"),
});

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await getCachedSession(id);
    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const recordings = await listRecordings(id);
    return NextResponse.json({ recordings });
  } catch (error) {
    console.error("GET /api/sessions/[id]/recordings error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar rekaman sesi.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await getCachedSession(id);
    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = createRecordingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pembuatan rekaman tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const manifest = await createRecording(id, {
      mimeType: parsed.data.mimeType,
      source: parsed.data.source,
    });

    return NextResponse.json({ recording: manifest }, { status: 201 });
  } catch (error) {
    console.error("POST /api/sessions/[id]/recordings error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat rekaman baru.",
      },
      { status: 500 }
    );
  }
}
