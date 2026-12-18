import fs from "node:fs";
import { stat } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteRecording,
  finalizeRecording,
  getRecording,
  getRecordingFilePath,
} from "@/lib/recordings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; recId: string }> };

const finalizeRecordingSchema = z.object({
  status: z.literal("complete"),
  durationMs: z.number().min(0).optional().default(0),
});

function nodeStreamToWeb(
  nodeStream: fs.ReadStream
): ReadableStream<Uint8Array> {
  let finished = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on("data", (chunk) => {
        if (finished) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        controller.enqueue(new Uint8Array(buf));
        if (controller.desiredSize !== null && controller.desiredSize <= 0) {
          nodeStream.pause();
        }
      });
      nodeStream.on("end", () => {
        if (finished) return;
        finished = true;
        controller.close();
      });
      nodeStream.on("error", (err) => {
        if (finished) return;
        finished = true;
        controller.error(err);
      });
      nodeStream.on("close", () => {
        if (!finished) {
          finished = true;
          try {
            controller.close();
          } catch {
            // Stream already closed or errored
          }
        }
      });
    },
    pull() {
      if (!finished) {
        nodeStream.resume();
      }
    },
    cancel() {
      finished = true;
      nodeStream.destroy();
    },
  });
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return null;

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start: number;
  let end: number;

  if (!startStr) {
    const suffixLength = Number(endStr);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr ? Math.min(Number(endStr), totalSize - 1) : totalSize - 1;
  }

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return null;
  }

  return { start, end };
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id, recId } = await context.params;
    const manifest = await getRecording(id, recId);
    if (!manifest) {
      return NextResponse.json(
        { error: "Rekaman tidak ditemukan." },
        { status: 404 }
      );
    }

    const filePath = getRecordingFilePath(manifest);
    const fileInfo = await stat(filePath).catch(() => null);
    if (!fileInfo) {
      return NextResponse.json(
        { error: "File rekaman tidak ditemukan." },
        { status: 404 }
      );
    }

    const totalSize = fileInfo.size;
    const download = request.nextUrl.searchParams.get("download") === "1";

    const headers: Record<string, string> = {
      "Content-Type": manifest.mimeType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
    };

    if (download) {
      headers["Content-Disposition"] =
        `attachment; filename="dadaotalk-${id}-${recId}.${manifest.ext}"`;
    }

    const rangeHeader = request.headers.get("range");

    if (totalSize === 0) {
      if (rangeHeader) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": "bytes */0",
          },
        });
      }
      return new NextResponse(new Uint8Array(0), {
        status: 200,
        headers: {
          ...headers,
          "Content-Length": "0",
        },
      });
    }

    if (rangeHeader) {
      const parsedRange = parseByteRange(rangeHeader, totalSize);
      if (!parsedRange) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${totalSize}`,
          },
        });
      }

      const { start, end } = parsedRange;
      const chunkLength = end - start + 1;
      const stream = nodeStreamToWeb(
        fs.createReadStream(filePath, { start, end })
      );

      return new NextResponse(stream, {
        status: 206,
        headers: {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Content-Length": String(chunkLength),
        },
      });
    }

    const stream = nodeStreamToWeb(fs.createReadStream(filePath));
    return new NextResponse(stream, {
      status: 200,
      headers: {
        ...headers,
        "Content-Length": String(totalSize),
      },
    });
  } catch (error) {
    console.error("GET /api/sessions/[id]/recordings/[recId] error:", error);
    const message =
      error instanceof Error ? error.message : "Gagal memuat file rekaman.";
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id, recId } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = finalizeRecordingSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data penyelesaian rekaman tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const recording = await finalizeRecording(id, recId, {
      durationMs: parsed.data.durationMs,
    });
    if (!recording) {
      return NextResponse.json(
        { error: "Rekaman tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ recording });
  } catch (error) {
    console.error("PATCH /api/sessions/[id]/recordings/[recId] error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menyelesaikan rekaman.";
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id, recId } = await context.params;
    const deleted = await deleteRecording(id, recId);
    if (!deleted) {
      return NextResponse.json(
        { error: "Rekaman tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/sessions/[id]/recordings/[recId] error:", error);
    const message =
      error instanceof Error ? error.message : "Gagal menghapus rekaman.";
    const status = message.includes("tidak valid") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
