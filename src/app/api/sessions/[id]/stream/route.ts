import { NextRequest } from "next/server";
import { and, asc, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, transcriptSegments } from "@/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

const POLL_INTERVAL_MS = 1000;
const HEARTBEAT_INTERVAL_MS = 15000;

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const afterSeqParam = request.nextUrl.searchParams.get("afterSeq");
  const parsedAfterSeq = afterSeqParam ? Number.parseInt(afterSeqParam, 10) : 0;
  let lastSeq = Number.isFinite(parsedAfterSeq) && parsedAfterSeq >= 0 ? parsedAfterSeq : 0;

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

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let polling = false;
      let lastStatus = initialSession.status;
      let lastDirection = initialSession.direction;
      let lastTitle = initialSession.title;

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        sendRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const poll = async () => {
        if (closed || polling) return;
        polling = true;
        try {
          const [newSegments, sessionRows] = await Promise.all([
            db
              .select()
              .from(transcriptSegments)
              .where(
                and(
                  eq(transcriptSegments.sessionId, id),
                  gt(transcriptSegments.seq, lastSeq)
                )
              )
              .orderBy(asc(transcriptSegments.seq)),
            db
              .select({
                status: sessions.status,
                direction: sessions.direction,
                title: sessions.title,
                endedAt: sessions.endedAt,
              })
              .from(sessions)
              .where(eq(sessions.id, id))
              .limit(1),
          ]);

          for (const segment of newSegments) {
            lastSeq = Math.max(lastSeq, segment.seq);
            sendEvent("segment", segment);
          }

          const currentSession = sessionRows[0];
          if (!currentSession) {
            sendEvent("status", {
              status: "ended",
              deleted: true,
            });
            cleanup();
            return;
          }

          if (
            currentSession.status !== lastStatus ||
            currentSession.direction !== lastDirection ||
            currentSession.title !== lastTitle
          ) {
            lastStatus = currentSession.status;
            lastDirection = currentSession.direction;
            lastTitle = currentSession.title;
            sendEvent("status", currentSession);
          }
        } catch (err) {
          console.error("SSE poll error:", err);
        } finally {
          polling = false;
        }
      };

      // Send initial status snapshot & immediately flush any backlog afterSeq
      sendEvent("status", {
        status: initialSession.status,
        direction: initialSession.direction,
        title: initialSession.title,
        endedAt: initialSession.endedAt,
      });
      void poll();

      const pollTimer = setInterval(() => {
        void poll();
      }, POLL_INTERVAL_MS);

      const heartbeatTimer = setInterval(() => {
        sendRaw(`: heartbeat ${Date.now()}\n\n`);
      }, HEARTBEAT_INTERVAL_MS);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(pollTimer);
        clearInterval(heartbeatTimer);
        request.signal.removeEventListener("abort", cleanup);
        try {
          controller.close();
        } catch {
          // Stream already closed
        }
      };

      if (request.signal.aborted) {
        cleanup();
      } else {
        request.signal.addEventListener("abort", cleanup);
      }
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
