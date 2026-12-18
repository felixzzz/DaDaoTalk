import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SessionMode, TranslationDirection } from "@/db/schema";
import { isValidJobId } from "@/lib/media/job-store";
import { parseMediaUrl } from "@/lib/media/sources";
import {
  processVideoTranscribeAndSummarize,
  type MediaPipelineEvent,
} from "@/lib/media/transcribe-video";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const jsonRequestSchema = z
  .object({
    resumeJobId: z.string().trim().min(1).max(80).optional(),
    url: z.string().trim().max(2048).optional(),
    title: z.string().trim().max(200).optional(),
    mode: z.enum(["meeting", "mimbar"]).optional().default("meeting"),
    direction: z
      .enum(["auto", "id-to-zh", "zh-to-id"])
      .optional()
      .default("auto"),
    contextNotes: z.string().trim().max(4000).optional().default(""),
    includePinyin: z.boolean().optional().default(true),
  })
  .refine((data) => Boolean(data.resumeJobId) || Boolean(data.url), {
    message: "Link video atau ID pekerjaan untuk dilanjutkan wajib diisi.",
  });

function parseMode(val: unknown): SessionMode {
  return val === "mimbar" ? "mimbar" : "meeting";
}

function parseDirection(val: unknown): TranslationDirection {
  if (val === "id-to-zh" || val === "zh-to-id" || val === "auto") {
    return val;
  }
  return "auto";
}

function encodeSseEvent(payload: unknown): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") ?? "";

    let resumeJobId: string | undefined;
    let file: File | undefined;
    let url: string | undefined;
    let title: string | undefined;
    let mode: SessionMode = "meeting";
    let direction: TranslationDirection = "auto";
    let contextNotes = "";
    let includePinyin = true;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const uploaded = formData.get("file");
      const urlField = formData.get("url");
      const titleField = formData.get("title");
      const modeField = formData.get("mode");
      const directionField = formData.get("direction");
      const notesField = formData.get("contextNotes");
      const pinyinField = formData.get("includePinyin");

      if (uploaded instanceof File && uploaded.size > 0) {
        file = uploaded;
      }
      if (typeof urlField === "string" && urlField.trim()) {
        url = urlField.trim();
      }
      if (typeof titleField === "string" && titleField.trim()) {
        title = titleField.trim().slice(0, 200);
      }
      mode = parseMode(modeField);
      direction = parseDirection(directionField);
      if (typeof notesField === "string") {
        contextNotes = notesField.trim().slice(0, 4000);
      }
      if (pinyinField === "false" || pinyinField === "0") {
        includePinyin = false;
      }

      if (!file && !url) {
        return NextResponse.json(
          {
            error: "File video atau link YouTube/Google Drive wajib disertakan.",
          },
          { status: 400 }
        );
      }
    } else {
      const body = await request.json().catch(() => null);
      const parsed = jsonRequestSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ?? "Payload permintaan tidak valid.",
          },
          { status: 400 }
        );
      }

      resumeJobId = parsed.data.resumeJobId;
      url = parsed.data.url;
      title = parsed.data.title;
      mode = parsed.data.mode;
      direction = parsed.data.direction;
      contextNotes = parsed.data.contextNotes;
      includePinyin = parsed.data.includePinyin;
    }

    if (resumeJobId && !isValidJobId(resumeJobId)) {
      return NextResponse.json(
        { error: "ID pekerjaan tidak valid." },
        { status: 400 }
      );
    }

    if (!resumeJobId && url && !file) {
      const validated = parseMediaUrl(url);
      if (!validated) {
        return NextResponse.json(
          {
            error:
              "URL tidak didukung. Masukkan link YouTube (youtube.com / youtu.be) atau Google Drive (drive.google.com/file/d/...).",
          },
          { status: 400 }
        );
      }
    }

    const abortController = new AbortController();
    request.signal.addEventListener("abort", () => {
      abortController.abort();
    });

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        let currentJobId = resumeJobId;
        const safeEnqueue = (payload: unknown) => {
          if (closed) return;
          try {
            controller.enqueue(encodeSseEvent(payload));
          } catch {
            closed = true;
          }
        };

        const heartbeat = setInterval(() => {
          if (closed) return;
          try {
            controller.enqueue(new TextEncoder().encode(": ping\n\n"));
          } catch {
            closed = true;
          }
        }, 10_000);

        try {
          await processVideoTranscribeAndSummarize({
            resumeJobId,
            file,
            url,
            title,
            mode,
            direction,
            contextNotes,
            includePinyin,
            signal: abortController.signal,
            onEvent: (event: MediaPipelineEvent) => {
              if (event.type === "metadata") {
                currentJobId = event.jobId;
              } else if (event.type === "progress" && event.jobId) {
                currentJobId = event.jobId;
              }
              safeEnqueue(event);
            },
          });
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "Terjadi kesalahan saat memproses video.";
          console.error("POST /api/media/process stream error:", err);
          safeEnqueue({
            type: "error",
            error: message,
            jobId: currentJobId,
          });
        } finally {
          clearInterval(heartbeat);
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // ignore close error
            }
          }
        }
      },
      cancel() {
        abortController.abort();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("POST /api/media/process error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memulai pemrosesan video.",
      },
      { status: 500 }
    );
  }
}
