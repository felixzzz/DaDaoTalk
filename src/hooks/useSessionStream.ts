"use client";

import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  AudioChannelHint,
  DetectedLanguage,
  SessionMode,
  SessionStatus,
  SpeakerProfile,
  TranslationDirection,
} from "@/db/schema";

export interface SessionData {
  id: string;
  roomCode: string;
  title: string;
  mode: SessionMode;
  direction: TranslationDirection;
  status: SessionStatus;
  contextNotes: string;
  speakers?: SpeakerProfile[];
  createdAt: string;
  endedAt: string | null;
}

export interface SegmentData {
  id: string;
  sessionId: string;
  seq: number;
  detectedLang: DetectedLanguage;
  sourceText: string;
  textId: string;
  textZhTw: string;
  pinyin: string;
  speakerId?: string;
  speakerLabel?: string;
  audioChannel?: AudioChannelHint;
  createdAt: string;
}

export interface SessionStatusUpdate {
  status?: SessionStatus;
  mode?: SessionMode;
  direction?: TranslationDirection;
  title?: string;
  contextNotes?: string;
  endedAt?: string | null;
  deleted?: boolean;
}

export interface UseSessionStreamOptions {
  sessionId: string;
  initialSegments?: SegmentData[];
  enabled?: boolean;
  onStatusUpdate?: (update: SessionStatusUpdate) => void;
  onSpeakersUpdate?: (speakers: SpeakerProfile[]) => void;
}

export interface UseSessionStreamResult {
  segments: SegmentData[];
  setSegments: Dispatch<SetStateAction<SegmentData[]>>;
  connected: boolean;
  statusUpdate: SessionStatusUpdate | null;
}

export function mergeSegments(
  prev: SegmentData[],
  incoming: SegmentData[]
): SegmentData[] {
  if (incoming.length === 0) return prev;
  const map = new Map<string, SegmentData>();
  for (const item of prev) map.set(item.id, item);
  for (const item of incoming) map.set(item.id, item);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

function getMaxSeq(list: SegmentData[]): number {
  let max = 0;
  for (const item of list) {
    if (typeof item.seq === "number" && item.seq > max) {
      max = item.seq;
    }
  }
  return max;
}

export function useSessionStream({
  sessionId,
  initialSegments = [],
  enabled = true,
  onStatusUpdate,
  onSpeakersUpdate,
}: UseSessionStreamOptions): UseSessionStreamResult {
  const [segments, setSegments] = useState<SegmentData[]>(initialSegments);
  const [connected, setConnected] = useState(false);
  const [statusUpdate, setStatusUpdate] = useState<SessionStatusUpdate | null>(
    null
  );

  const lastSeqRef = useRef<number>(getMaxSeq(initialSegments));
  const prevSessionIdRef = useRef<string>(sessionId);
  const onStatusUpdateRef = useRef(onStatusUpdate);
  const onSpeakersUpdateRef = useRef(onSpeakersUpdate);

  useEffect(() => {
    onStatusUpdateRef.current = onStatusUpdate;
  }, [onStatusUpdate]);

  useEffect(() => {
    onSpeakersUpdateRef.current = onSpeakersUpdate;
  }, [onSpeakersUpdate]);

  // Reset or merge when sessionId or initialSegments change
  useEffect(() => {
    const sessionChanged = prevSessionIdRef.current !== sessionId;
    if (sessionChanged) {
      prevSessionIdRef.current = sessionId;
      lastSeqRef.current = getMaxSeq(initialSegments);
      setSegments(initialSegments);
      setStatusUpdate(null);
      return;
    }

    if (initialSegments.length > 0) {
      const incomingMax = getMaxSeq(initialSegments);
      if (incomingMax > lastSeqRef.current) {
        lastSeqRef.current = incomingMax;
      }
      setSegments((prev) => mergeSegments(prev, initialSegments));
    }
  }, [sessionId, initialSegments]);

  // Keep lastSeqRef in sync with latest segment seq
  useEffect(() => {
    const currentMax = getMaxSeq(segments);
    if (currentMax > lastSeqRef.current) {
      lastSeqRef.current = currentMax;
    }
  }, [segments]);

  // Subscribe to SSE stream
  useEffect(() => {
    if (!sessionId || !enabled) {
      setConnected(false);
      return;
    }

    const startAfterSeq = Math.max(
      lastSeqRef.current,
      getMaxSeq(initialSegments)
    );
    lastSeqRef.current = startAfterSeq;

    const url = `/api/sessions/${encodeURIComponent(sessionId)}/stream?afterSeq=${startAfterSeq}`;
    const es = new EventSource(url);

    const handleSegmentPayload = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        if (!parsed) return;

        if (parsed.type === "segment" && parsed.segment) {
          setSegments((prev) => mergeSegments(prev, [parsed.segment]));
        } else if (
          parsed.type === "segments" &&
          Array.isArray(parsed.segments)
        ) {
          setSegments((prev) => mergeSegments(prev, parsed.segments));
        } else if (parsed.segment && parsed.segment.id) {
          setSegments((prev) => mergeSegments(prev, [parsed.segment]));
        } else if (parsed.id && typeof parsed.seq === "number") {
          setSegments((prev) => mergeSegments(prev, [parsed]));
        } else if (Array.isArray(parsed)) {
          setSegments((prev) => mergeSegments(prev, parsed));
        }
      } catch {
        // Ignore malformed or heartbeat frames
      }
    };

    const handleSegmentUpdated = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        const updated: SegmentData | undefined = parsed?.segment ?? parsed;
        if (!updated || !updated.id) return;

        setSegments((prev) => {
          const exists = prev.some((s) => s.id === updated.id);
          if (exists) {
            return prev.map((s) => (s.id === updated.id ? updated : s));
          }
          return mergeSegments(prev, [updated]);
        });
      } catch {
        // Ignore malformed frame
      }
    };

    const handleSegmentDeleted = (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        const deletedId: string | undefined =
          typeof parsed === "string"
            ? parsed
            : parsed?.id ?? parsed?.segmentId;
        if (!deletedId) return;

        setSegments((prev) => prev.filter((s) => s.id !== deletedId));
      } catch {
        // Ignore malformed frame
      }
    };

    const handleStatus = (raw: string) => {
      try {
        const data = JSON.parse(raw);
        if (!data) return;

        const patch: SessionStatusUpdate =
          typeof data === "string"
            ? { status: data as SessionStatus }
            : {
                ...(data.status !== undefined ? { status: data.status } : {}),
                ...(data.mode !== undefined ? { mode: data.mode } : {}),
                ...(data.direction !== undefined
                  ? { direction: data.direction }
                  : {}),
                ...(data.title !== undefined ? { title: data.title } : {}),
                ...(data.contextNotes !== undefined
                  ? { contextNotes: data.contextNotes }
                  : {}),
                ...(data.endedAt !== undefined
                  ? { endedAt: data.endedAt }
                  : {}),
                ...(data.deleted !== undefined
                  ? { deleted: Boolean(data.deleted) }
                  : {}),
              };

        if (Object.keys(patch).length > 0) {
          setStatusUpdate(patch);
          onStatusUpdateRef.current?.(patch);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const handleSpeakers = (raw: string) => {
      try {
        const data = JSON.parse(raw);
        if (Array.isArray(data?.speakers)) {
          onSpeakersUpdateRef.current?.(data.speakers);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    const handleSpeakerRenamed = (raw: string) => {
      try {
        const data = JSON.parse(raw);
        const speakerId =
          typeof data?.speakerId === "string" ? data.speakerId : "";
        const speakerLabel =
          typeof data?.speakerLabel === "string" ? data.speakerLabel : "";
        if (!speakerId || !speakerLabel) return;

        setSegments((prev) =>
          prev.map((s) =>
            s.speakerId === speakerId ? { ...s, speakerLabel } : s
          )
        );
      } catch {
        // Ignore malformed frame
      }
    };

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => handleSegmentPayload(e.data);
    es.addEventListener("segment", (e) =>
      handleSegmentPayload((e as MessageEvent).data)
    );
    es.addEventListener("segments", (e) =>
      handleSegmentPayload((e as MessageEvent).data)
    );
    es.addEventListener("segment_updated", (e) =>
      handleSegmentUpdated((e as MessageEvent).data)
    );
    es.addEventListener("segment_deleted", (e) =>
      handleSegmentDeleted((e as MessageEvent).data)
    );
    es.addEventListener("status", (e) =>
      handleStatus((e as MessageEvent).data)
    );
    es.addEventListener("speakers", (e) =>
      handleSpeakers((e as MessageEvent).data)
    );
    es.addEventListener("speaker_renamed", (e) =>
      handleSpeakerRenamed((e as MessageEvent).data)
    );

    return () => {
      es.close();
      setConnected(false);
    };
  }, [sessionId, enabled]);

  return {
    segments,
    setSegments,
    connected,
    statusUpdate,
  };
}
