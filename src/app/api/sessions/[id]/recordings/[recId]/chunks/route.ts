import { NextRequest, NextResponse } from "next/server";
import {
  appendChunk,
  MAX_CHUNK_BYTES,
  RecordingAlreadyCompleteError,
  RecordingChunkGapError,
  RecordingNotFoundError,
  RecordingTooLargeError,
} from "@/lib/recordings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; recId: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id, recId } = await context.params;
    const rawIndex = request.headers.get("x-chunk-index")?.trim() ?? "";
    if (!/^\d+$/.test(rawIndex)) {
      return NextResponse.json(
        { error: "Header x-chunk-index harus berupa bilangan bulat >= 0." },
        { status: 400 }
      );
    }

    const index = Number(rawIndex);
    if (!Number.isSafeInteger(index) || index < 0) {
      return NextResponse.json(
        { error: "Header x-chunk-index tidak valid." },
        { status: 400 }
      );
    }

    const arrayBuffer = await request.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_CHUNK_BYTES) {
      return NextResponse.json(
        { error: "Ukuran chunk rekaman melebihi batas 8 MB." },
        { status: 413 }
      );
    }

    const result = await appendChunk(
      id,
      recId,
      index,
      Buffer.from(arrayBuffer)
    );

    return NextResponse.json({
      manifest: result.manifest,
      skipped: result.skipped,
    });
  } catch (error) {
    if (error instanceof RecordingChunkGapError) {
      return NextResponse.json(
        { error: error.message, expectedIndex: error.expectedIndex },
        { status: 409 }
      );
    }
    if (error instanceof RecordingTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    if (error instanceof RecordingNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof RecordingAlreadyCompleteError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error(
      "POST /api/sessions/[id]/recordings/[recId]/chunks error:",
      error
    );
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menyimpan chunk rekaman.";
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
