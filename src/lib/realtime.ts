import { EventEmitter } from "node:events";
import type {
  SessionStatus,
  TranslationDirection,
  transcriptSegments,
} from "@/db/schema";

export type TranscriptSegment = typeof transcriptSegments.$inferSelect;

export interface SessionStatusEvent {
  status: SessionStatus;
  direction?: TranslationDirection;
  title?: string;
  endedAt?: Date | string | null;
  deleted?: boolean;
}

export type RealtimeEvent =
  | { type: "segment"; data: TranscriptSegment }
  | { type: "segment_updated"; data: TranscriptSegment }
  | { type: "segment_deleted"; data: { id: string } }
  | { type: "status"; data: SessionStatusEvent };

export type RealtimeListener = (event: RealtimeEvent) => void;

class SessionRealtimeBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    // Support many simultaneous audience & projector SSE connections per session
    this.emitter.setMaxListeners(0);
  }

  private channel(sessionId: string): string {
    return `session:${sessionId}`;
  }

  publish(sessionId: string, event: RealtimeEvent): void {
    this.emitter.emit(this.channel(sessionId), event);
  }

  subscribe(sessionId: string, listener: RealtimeListener): () => void {
    const ch = this.channel(sessionId);
    this.emitter.on(ch, listener);
    return () => {
      this.emitter.off(ch, listener);
    };
  }

  listenerCount(sessionId: string): number {
    return this.emitter.listenerCount(this.channel(sessionId));
  }
}

const globalForRealtime = globalThis as typeof globalThis & {
  __dadaotalkRealtimeBus?: SessionRealtimeBus;
};

export const realtimeBus: SessionRealtimeBus =
  globalForRealtime.__dadaotalkRealtimeBus ??
  (globalForRealtime.__dadaotalkRealtimeBus = new SessionRealtimeBus());

export function subscribeSession(
  sessionId: string,
  listener: RealtimeListener
): () => void {
  return realtimeBus.subscribe(sessionId, listener);
}

export function emitSegment(
  sessionId: string,
  segment: TranscriptSegment
): void {
  realtimeBus.publish(sessionId, { type: "segment", data: segment });
}

export function emitSegmentUpdated(
  sessionId: string,
  segment: TranscriptSegment
): void {
  realtimeBus.publish(sessionId, { type: "segment_updated", data: segment });
}

export function emitSegmentDeleted(sessionId: string, segmentId: string): void {
  realtimeBus.publish(sessionId, {
    type: "segment_deleted",
    data: { id: segmentId },
  });
}

export function emitSessionStatus(
  sessionId: string,
  status: SessionStatusEvent
): void {
  realtimeBus.publish(sessionId, { type: "status", data: status });
}
