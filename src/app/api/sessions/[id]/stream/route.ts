import { NextRequest } from "next/server";
import { and, asc, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, transcriptSegments } from "@/db/schema";
import { subscribeSession, type RealtimeEvent } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const HEARTBEAT_INTERVAL_MS = 15000;

function parseLastSeq(request: NextRequest): number {
  const raw =
    request.headers.get("last-event-id") ??
    request.nextUrl.searchParams.get("afterSeq");
  if (!raw) return 0;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  let lastSeq = parseLastSeq(request);

  const db = getDb();
  const [initialSession] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, id))
    .limit(1);

  if (!initialSession) {
    return new Response(
      JSON.stringify({ error: "Sesi tidak ditemukan." }),
      {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let catchupComplete = false;
      const pendingEvents: RealtimeEvent[] = [];

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendEvent = (event: string, data: unknown, eventId?: string) => {
        const idLine = eventId !== undefined ? `id: ${eventId}\n` : "";
        sendRaw(`${idLine}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const handleEvent = (event: RealtimeEvent) => {
        if (closed) return;
        switch (event.type) {
          case "segment": {
            if (event.data.seq <= lastSeq) return;
            lastSeq = Math.max(lastSeq, event.data.seq);
            sendEvent("segment", event.data, String(event.data.seq));
            break;
          }
          case "segment_updated": {
            sendEvent("segment_updated", event.data);
            break;
          }
          case "segment_deleted": {
            sendEvent("segment_deleted", event.data);
            break;
          }
          case "status": {
            sendEvent("status", event.data);
            if (event.data.deleted) {
              cleanup();
            }
            break;
          }
          case "speakers": {
            sendEvent("speakers", event.data);
            break;
          }
          case "speaker_renamed": {
            sendEvent("speaker_renamed", event.data);
            break;
          }
        }
      };

      // Subscribe before initial catch-up so no events are missed in between
      const unsubscribe = subscribeSession(id, (event) => {
        if (closed) return;
        if (!catchupComplete) {
          pendingEvents.push(event);
          return;
        }
        handleEvent(event);
      });

      const heartbeatTimer = setInterval(() => {
        sendRaw(`: heartbeat ${Date.now()}\n\n`);
      }, HEARTBEAT_INTERVAL_MS);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeatTimer);
        unsubscribe();
        request.signal.removeEventListener("abort", cleanup);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };
      cleanupFn = cleanup;

      if (request.signal.aborted) {
        cleanup();
        return;
      }
      request.signal.addEventListener("abort", cleanup);

      // Send initial status snapshot
      sendEvent("status", {
        status: initialSession.status,
        direction: initialSession.direction,
        title: initialSession.title,
        endedAt: initialSession.endedAt,
      });
      sendEvent("speakers", {
        speakers: initialSession.speakers ?? [],
      });

      // Perform one-time DB catch-up for segments with seq > lastSeq
      void (async () => {
        try {
          const backlog = await db
            .select()
            .from(transcriptSegments)
            .where(
              and(
                eq(transcriptSegments.sessionId, id),
                gt(transcriptSegments.seq, lastSeq)
              )
            )
            .orderBy(asc(transcriptSegments.seq));

          if (closed) return;

          for (const segment of backlog) {
            lastSeq = Math.max(lastSeq, segment.seq);
            sendEvent("segment", segment, String(segment.seq));
          }

          catchupComplete = true;
          for (const event of pendingEvents.splice(0, pendingEvents.length)) {
            handleEvent(event);
          }
        } catch (err) {
          console.error("SSE initial catch-up error:", err);
          catchupComplete = true;
          for (const event of pendingEvents.splice(0, pendingEvents.length)) {
            handleEvent(event);
          }
        }
      })();
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
