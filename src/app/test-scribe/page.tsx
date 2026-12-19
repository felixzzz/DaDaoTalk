"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Languages,
  Loader2,
  Mic,
  Monitor,
  Moon,
  Radio,
  RefreshCw,
  Send,
  Settings,
  Square,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { TranslationDirection } from "@/db/schema";
import { computeRms, type AudioSourceMode } from "@/lib/audio/capture-engine";
import {
  encodePcm16kMonoBytes,
  uint8ArrayToBase64,
} from "@/lib/audio/wav-encoder";
import {
  ELEVENLABS_REALTIME_MODELS,
  buildRealtimeScribeWsUrl,
  type ElevenLabsRealtimeModel,
  type RealtimeCommitStrategy,
} from "@/lib/stt/elevenlabs-realtime";

type WsStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "sleeping"
  | "error";

interface CommittedSegment {
  id: string;
  seq: number;
  createdAt: string;
  text: string;
  languageCode?: string;
  speakerId?: string;
  translating?: boolean;
  translationError?: string;
  textId?: string;
  textZhTw?: string;
  pinyin?: string;
  translationMeta?: string;
}

interface WsLogEntry {
  id: string;
  time: string;
  dir: "in" | "out" | "info";
  type: string;
  summary: string;
}

interface ScribeWord {
  text?: string;
  type?: string;
  speaker_id?: string;
  speakerId?: string;
}

const MODEL_LABELS: Record<ElevenLabsRealtimeModel, string> = {
  scribe_v3_live: "scribe_v3_live (Paling akurat · turn_prediction & multilang)",
  scribe_v2_realtime: "scribe_v2_realtime (Realtime v2 standar)",
  scribe_v2_realtime_turbo: "scribe_v2_realtime_turbo (Realtime v2 cepat)",
  scribe_v2_realtime_lite: "scribe_v2_realtime_lite (Realtime v2 paling hemat)",
};

const AUTO_SLEEP_OPTIONS = [5, 8, 12, 20] as const;
const WORKLET_PROCESSOR_NAME = "dadaotalk-wss-pcm-capture";
const WORKLET_FRAME_SIZE = 2048;
const TARGET_CHUNK_MS = 200;
const SLEEP_PRE_ROLL_MS = 300;
const WAKE_MAX_BUFFER_MS = 3000;
const MAX_WS_LOGS = 50;

const WORKLET_PROCESSOR_CODE = `
class DaDaoTalkWssPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(${WORKLET_FRAME_SIZE});
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const channel = input[0];
    let readOffset = 0;
    while (readOffset < channel.length) {
      const space = this._buffer.length - this._offset;
      const toCopy = Math.min(space, channel.length - readOffset);
      this._buffer.set(channel.subarray(readOffset, readOffset + toCopy), this._offset);
      this._offset += toCopy;
      readOffset += toCopy;
      if (this._offset >= this._buffer.length) {
        const chunk = this._buffer;
        this.port.postMessage(chunk, [chunk.buffer]);
        this._buffer = new Float32Array(${WORKLET_FRAME_SIZE});
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("${WORKLET_PROCESSOR_NAME}", DaDaoTalkWssPcmCaptureProcessor);
`;

function concatFloat32(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function getDominantSpeakerFromWords(words: unknown): string | undefined {
  if (!Array.isArray(words) || words.length === 0) return undefined;
  const counts = new Map<string, number>();
  for (const raw of words) {
    const w = raw as ScribeWord;
    if (w.type && w.type !== "word") continue;
    const spk = (w.speaker_id ?? w.speakerId ?? "").trim();
    if (!spk) continue;
    counts.set(spk, (counts.get(spk) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestCount = 0;
  for (const [id, count] of counts.entries()) {
    if (count > bestCount) {
      best = id;
      bestCount = count;
    }
  }
  return best;
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString("id-ID", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function TestScribePage() {
  // Audio & WS options
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("mic");
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [selectedModel, setSelectedModel] =
    useState<ElevenLabsRealtimeModel>("scribe_v3_live");
  const [commitStrategy, setCommitStrategy] =
    useState<RealtimeCommitStrategy>("turn_prediction");
  const [direction, setDirection] = useState<TranslationDirection>("auto");
  const [useKeyterms, setUseKeyterms] = useState(false);
  const [filterBackgroundAudio, setFilterBackgroundAudio] = useState(true);
  const [noVerbatim, setNoVerbatim] = useState(true);
  const [diarize, setDiarize] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(true);

  // Auto-Sleep (VAD-gated WSS) options
  const [autoSleepEnabled, setAutoSleepEnabled] = useState(true);
  const [autoSleepSecs, setAutoSleepSecs] = useState<number>(8);
  const [vadThreshold, setVadThreshold] = useState<number>(0.015);

  // Live state
  const [wsStatus, setWsStatus] = useState<WsStatus>("disconnected");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [chunksSent, setChunksSent] = useState(0);
  const [activeWsSeconds, setActiveWsSeconds] = useState(0);
  const [sleepingSeconds, setSleepingSeconds] = useState(0);
  const [partialText, setPartialText] = useState("");
  const [partialLang, setPartialLang] = useState<string | null>(null);
  const [turnProbability, setTurnProbability] = useState<number | null>(null);
  const [segments, setSegments] = useState<CommittedSegment[]>([]);
  const [logsOpen, setLogsOpen] = useState(false);
  const [wsLogs, setWsLogs] = useState<WsLogEntry[]>([]);

  // Refs for cleanup, timers & streaming callbacks
  const wsStatusRef = useRef<WsStatus>("disconnected");
  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const tabStreamRef = useRef<MediaStream | null>(null);
  const tabDisplayStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const usageTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sleepDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pcmBufferRef = useRef<Float32Array[]>([]);
  const pcmSampleCountRef = useRef(0);
  const isCaptureActiveRef = useRef(false);
  const manualCloseWsRef = useRef(false);
  const wakingRef = useRef(false);
  const sleepingTransitionRef = useRef(false);
  const lastSpeechAtRef = useRef(0);
  const serverKeytermsRef = useRef<string[]>([]);
  const needsPreviousTextRef = useRef(false);
  const lastCommittedTextRef = useRef("");

  const autoTranslateRef = useRef(autoTranslate);
  autoTranslateRef.current = autoTranslate;
  const directionRef = useRef(direction);
  directionRef.current = direction;
  const selectedModelRef = useRef(selectedModel);
  selectedModelRef.current = selectedModel;
  const commitStrategyRef = useRef(commitStrategy);
  commitStrategyRef.current = commitStrategy;
  const useKeytermsRef = useRef(useKeyterms);
  useKeytermsRef.current = useKeyterms;
  const filterBackgroundAudioRef = useRef(filterBackgroundAudio);
  filterBackgroundAudioRef.current = filterBackgroundAudio;
  const noVerbatimRef = useRef(noVerbatim);
  noVerbatimRef.current = noVerbatim;
  const diarizeRef = useRef(diarize);
  diarizeRef.current = diarize;
  const autoSleepEnabledRef = useRef(autoSleepEnabled);
  autoSleepEnabledRef.current = autoSleepEnabled;
  const autoSleepSecsRef = useRef(autoSleepSecs);
  autoSleepSecsRef.current = autoSleepSecs;
  const vadThresholdRef = useRef(vadThreshold);
  vadThresholdRef.current = vadThreshold;

  const seqCounterRef = useRef(0);
  const lastCommittedSegRef = useRef<{ id: string; text: string } | null>(null);
  const translatedIdsRef = useRef<Set<string>>(new Set());

  const setStatus = useCallback((next: WsStatus) => {
    wsStatusRef.current = next;
    setWsStatus(next);
  }, []);

  const appendLog = useCallback(
    (dir: WsLogEntry["dir"], type: string, summary: string) => {
      setWsLogs((prev) => {
        const entry: WsLogEntry = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          time: formatNowTime(),
          dir,
          type,
          summary,
        };
        return [entry, ...prev].slice(0, MAX_WS_LOGS);
      });
    },
    []
  );

  const refreshDevices = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.enumerateDevices
    ) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === "audioinput");
      setMicDevices(inputs);
      if (inputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(inputs[0].deviceId);
      }
    } catch {
      // Ignore before mic permission is granted
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  const closeWebSocketOnly = useCallback(() => {
    if (sleepDelayTimerRef.current) {
      clearTimeout(sleepDelayTimerRef.current);
      sleepDelayTimerRef.current = null;
    }
    const ws = wsRef.current;
    if (ws) {
      manualCloseWsRef.current = true;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        try {
          ws.close(1000);
        } catch {
          // ignore
        }
      }
    }
    setSessionId(null);
    setPartialText("");
    setPartialLang(null);
    setTurnProbability(null);
  }, []);

  const cleanupAll = useCallback(
    async (nextStatus?: WsStatus) => {
      isCaptureActiveRef.current = false;
      wakingRef.current = false;
      sleepingTransitionRef.current = false;

      if (levelTimerRef.current) {
        clearInterval(levelTimerRef.current);
        levelTimerRef.current = null;
      }
      if (usageTimerRef.current) {
        clearInterval(usageTimerRef.current);
        usageTimerRef.current = null;
      }

      closeWebSocketOnly();

      if (workletNodeRef.current) {
        workletNodeRef.current.port.onmessage = null;
        try {
          workletNodeRef.current.disconnect();
        } catch {
          // ignore
        }
        workletNodeRef.current = null;
      }

      if (processorNodeRef.current) {
        processorNodeRef.current.onaudioprocess = null;
        try {
          processorNodeRef.current.disconnect();
        } catch {
          // ignore
        }
        processorNodeRef.current = null;
      }

      if (muteGainRef.current) {
        try {
          muteGainRef.current.disconnect();
        } catch {
          // ignore
        }
        muteGainRef.current = null;
      }

      analyserRef.current = null;

      if (micStreamRef.current) {
        for (const t of micStreamRef.current.getTracks()) {
          t.onended = null;
          t.stop();
        }
        micStreamRef.current = null;
      }

      if (tabStreamRef.current) {
        for (const t of tabStreamRef.current.getTracks()) {
          t.onended = null;
          t.stop();
        }
        tabStreamRef.current = null;
      }

      if (tabDisplayStreamRef.current) {
        for (const t of tabDisplayStreamRef.current.getTracks()) {
          t.onended = null;
          t.stop();
        }
        tabDisplayStreamRef.current = null;
      }

      if (audioCtxRef.current) {
        try {
          if (audioCtxRef.current.state !== "closed") {
            await audioCtxRef.current.close();
          }
        } catch {
          // ignore
        }
        audioCtxRef.current = null;
      }

      pcmBufferRef.current = [];
      pcmSampleCountRef.current = 0;
      setAudioLevel(0);
      if (nextStatus) {
        setStatus(nextStatus);
      }
    },
    [closeWebSocketOnly, setStatus]
  );

  useEffect(() => {
    return () => {
      void cleanupAll();
    };
  }, [cleanupAll]);

  const translateSegment = useCallback(
    async (segId: string, text: string, lang?: string, spk?: string) => {
      if (!autoTranslateRef.current || !text.trim()) return;
      if (translatedIdsRef.current.has(segId)) return;
      translatedIdsRef.current.add(segId);

      setSegments((prev) =>
        prev.map((s) => (s.id === segId ? { ...s, translating: true } : s))
      );

      try {
        const res = await fetch("/api/stt/elevenlabs/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sttTranscript: text,
            sttDetectedLang: lang,
            sttSpeakerHint: spk,
            direction: directionRef.current,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSegments((prev) =>
            prev.map((s) =>
              s.id === segId
                ? {
                    ...s,
                    translating: false,
                    translationError:
                      data?.error || "Gagal menerjemahkan segmen.",
                  }
                : s
            )
          );
          return;
        }

        setSegments((prev) =>
          prev.map((s) =>
            s.id === segId
              ? {
                  ...s,
                  translating: false,
                  textId: data.textId || "",
                  textZhTw: data.textZhTw || "",
                  pinyin: data.pinyin || "",
                  translationMeta: `${data.provider ?? "ai"} · ${data.model ?? ""} · ${data.latencyMs ?? 0}ms`,
                }
              : s
          )
        );
      } catch (err) {
        setSegments((prev) =>
          prev.map((s) =>
            s.id === segId
              ? {
                  ...s,
                  translating: false,
                  translationError:
                    err instanceof Error ? err.message : "Kesalahan jaringan.",
                }
              : s
          )
        );
      }
    },
    []
  );

  const flushAudioBufferToWs = useCallback(
    (sampleRate: number, force = false) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (pcmSampleCountRef.current === 0) return;

      const minSamples = Math.round((sampleRate * TARGET_CHUNK_MS) / 1000);
      if (!force && pcmSampleCountRef.current < minSamples) return;

      const merged = concatFloat32(pcmBufferRef.current);
      pcmBufferRef.current = [];
      pcmSampleCountRef.current = 0;

      const pcmBytes = encodePcm16kMonoBytes(merged, sampleRate);
      if (pcmBytes.byteLength === 0) return;

      const base64 = uint8ArrayToBase64(pcmBytes);
      const payload: Record<string, unknown> = {
        message_type: "input_audio_chunk",
        audio_base_64: base64,
        commit: false,
        sample_rate: 16000,
      };
      if (needsPreviousTextRef.current && lastCommittedTextRef.current) {
        payload.previous_text = lastCommittedTextRef.current.slice(-50);
        needsPreviousTextRef.current = false;
      }

      ws.send(JSON.stringify(payload));
      setChunksSent((c) => c + 1);
    },
    []
  );

  const openWebSocketSession = useCallback(
    async (reason: "start" | "wake") => {
      if (wakingRef.current) return;
      if (reason === "wake" && !isCaptureActiveRef.current) return;

      wakingRef.current = true;
      manualCloseWsRef.current = false;
      sleepingTransitionRef.current = false;
      setStatus("connecting");

      try {
        appendLog(
          "info",
          reason === "wake" ? "auto_wake" : "token",
          reason === "wake"
            ? "Suara terdeteksi — meminta token baru untuk menyambungkan WSS..."
            : "Meminta single-use token realtime_scribe..."
        );

        const tokenRes = await fetch("/api/stt/elevenlabs/token", {
          method: "POST",
        });
        const tokenData = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenData?.token) {
          throw new Error(
            tokenData?.error || "Gagal mendapatkan single-use token ElevenLabs."
          );
        }

        if (!isCaptureActiveRef.current && reason === "wake") {
          return;
        }

        const token = String(tokenData.token);
        const serverKeyterms: string[] = Array.isArray(tokenData.keyterms)
          ? tokenData.keyterms
          : [];
        serverKeytermsRef.current = serverKeyterms;

        const dir = directionRef.current;
        const modelId = selectedModelRef.current;
        const langOptions =
          dir === "id-to-zh"
            ? {
                languageCode: "ind",
                secondaryLanguages: ["zho", "eng"],
                multilangMode: false,
              }
            : dir === "zh-to-id"
              ? {
                  languageCode: "zho",
                  secondaryLanguages: ["ind", "eng"],
                  multilangMode: false,
                }
              : {
                  multilangMode: modelId === "scribe_v3_live",
                };

        const wsUrl = buildRealtimeScribeWsUrl({
          token,
          modelId,
          commitStrategy: commitStrategyRef.current,
          ...langOptions,
          includeTimestamps: true,
          includeLanguageDetection: true,
          noVerbatim: noVerbatimRef.current,
          filterBackgroundAudio: filterBackgroundAudioRef.current,
          diarize: diarizeRef.current,
          keyterms: useKeytermsRef.current ? serverKeyterms : undefined,
        });

        appendLog(
          "out",
          "ws_connect",
          `Menghubungkan WSS (model=${modelId}, commit=${commitStrategyRef.current}, keyterms=${useKeytermsRef.current ? serverKeyterms.length : 0})`
        );

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          wakingRef.current = false;
          setStatus("connected");
          lastSpeechAtRef.current = Date.now();
          needsPreviousTextRef.current = reason === "wake";
          appendLog(
            "info",
            "ws_open",
            reason === "wake"
              ? "WebSocket aktif kembali, mengirim audio pre-roll..."
              : "WebSocket terbuka, mengirim audio PCM 16kHz..."
          );
          if (audioCtxRef.current) {
            flushAudioBufferToWs(audioCtxRef.current.sampleRate, true);
          }
          void refreshDevices();
        };

        ws.onmessage = (event: MessageEvent) => {
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          const msgType = String(payload.message_type ?? "");

          if (msgType === "session_started") {
            const sid =
              typeof payload.session_id === "string" ? payload.session_id : null;
            setSessionId(sid);
            appendLog("in", "session_started", `Session ID: ${sid ?? "-"}`);
            return;
          }

          if (msgType === "partial_transcript") {
            const txt = typeof payload.text === "string" ? payload.text : "";
            const lang =
              typeof payload.language_code === "string"
                ? payload.language_code
                : null;
            const tp =
              typeof payload.turn_probability === "number"
                ? payload.turn_probability
                : null;
            setPartialText(txt);
            setPartialLang(lang);
            setTurnProbability(tp);
            return;
          }

          if (msgType === "committed_transcript") {
            const txt =
              typeof payload.text === "string" ? payload.text.trim() : "";
            appendLog("in", "committed_transcript", txt || "(kosong)");
            setPartialText("");
            setTurnProbability(null);
            if (!txt) return;

            lastCommittedTextRef.current = txt;
            seqCounterRef.current += 1;
            const segId = `seg_${Date.now()}_${seqCounterRef.current}`;
            const newSeg: CommittedSegment = {
              id: segId,
              seq: seqCounterRef.current,
              createdAt: formatNowTime(),
              text: txt,
            };
            lastCommittedSegRef.current = { id: segId, text: txt };
            setSegments((prev) => [newSeg, ...prev]);
            void translateSegment(segId, txt);
            return;
          }

          if (msgType === "committed_transcript_with_timestamps") {
            const txt =
              typeof payload.text === "string" ? payload.text.trim() : "";
            const lang =
              typeof payload.language_code === "string"
                ? payload.language_code
                : undefined;
            const speakerId = getDominantSpeakerFromWords(payload.words);
            appendLog(
              "in",
              "committed_with_timestamps",
              `${txt} [${lang ?? "-"} / ${speakerId ?? "-"}]`
            );

            if (!txt) return;
            lastCommittedTextRef.current = txt;

            const last = lastCommittedSegRef.current;
            if (last && last.text === txt) {
              setSegments((prev) =>
                prev.map((s) =>
                  s.id === last.id
                    ? {
                        ...s,
                        languageCode: lang ?? s.languageCode,
                        speakerId: speakerId ?? s.speakerId,
                      }
                    : s
                )
              );
              lastCommittedSegRef.current = null;
            } else {
              seqCounterRef.current += 1;
              const segId = `seg_${Date.now()}_${seqCounterRef.current}`;
              const newSeg: CommittedSegment = {
                id: segId,
                seq: seqCounterRef.current,
                createdAt: formatNowTime(),
                text: txt,
                languageCode: lang,
                speakerId,
              };
              setSegments((prev) => [newSeg, ...prev]);
              void translateSegment(segId, txt, lang, speakerId);
            }
            return;
          }

          if (
            msgType === "error" ||
            msgType === "invalid_request" ||
            msgType === "auth_error" ||
            msgType === "quota_exceeded" ||
            msgType === "input_error" ||
            msgType === "rate_limited" ||
            typeof payload.error === "string"
          ) {
            const errDetail =
              typeof payload.error === "string"
                ? payload.error
                : JSON.stringify(payload);
            appendLog("in", msgType || "error", errDetail);
            setErrorMsg(`ElevenLabs WS (${msgType || "error"}): ${errDetail}`);
            if (msgType === "invalid_request" || msgType === "auth_error") {
              void cleanupAll("error");
            }
            return;
          }

          appendLog(
            "in",
            msgType || "message",
            JSON.stringify(payload).slice(0, 140)
          );
        };

        ws.onerror = () => {
          if (manualCloseWsRef.current) return;
          wakingRef.current = false;
          appendLog("info", "ws_error", "Koneksi WebSocket mengalami gangguan.");
          setErrorMsg("Koneksi WebSocket ElevenLabs gagal atau terputus.");
          void cleanupAll("error");
        };

        ws.onclose = (ev) => {
          wakingRef.current = false;
          if (manualCloseWsRef.current) return;
          appendLog(
            "info",
            "ws_close",
            `WebSocket ditutup (code=${ev.code}${ev.reason ? `, reason=${ev.reason}` : ""})`
          );
          if (isCaptureActiveRef.current) {
            void cleanupAll(ev.code === 1000 ? "disconnected" : "error");
            if (ev.code !== 1000) {
              setErrorMsg(
                `WebSocket ditutup oleh server (code ${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`
              );
            }
          }
        };
      } catch (err) {
        wakingRef.current = false;
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal membuka koneksi WebSocket ElevenLabs.";
        setErrorMsg(msg);
        appendLog("info", "ws_start_error", msg);
        await cleanupAll("error");
      }
    },
    [
      appendLog,
      cleanupAll,
      flushAudioBufferToWs,
      refreshDevices,
      setStatus,
      translateSegment,
    ]
  );

  const enterSleepMode = useCallback(() => {
    if (
      sleepingTransitionRef.current ||
      wsStatusRef.current !== "connected" ||
      !isCaptureActiveRef.current
    ) {
      return;
    }

    sleepingTransitionRef.current = true;
    const ws = wsRef.current;
    const audioCtx = audioCtxRef.current;

    if (ws && ws.readyState === WebSocket.OPEN) {
      if (audioCtx) {
        flushAudioBufferToWs(audioCtx.sampleRate, true);
      }
      try {
        ws.send(JSON.stringify({ message_type: "commit" }));
      } catch {
        // ignore send errors on closing
      }
    }

    appendLog(
      "info",
      "auto_sleep",
      `Hening ${autoSleepSecsRef.current}s — masuk Auto-Sleep (0 kredit ElevenLabs)`
    );

    sleepDelayTimerRef.current = setTimeout(() => {
      sleepDelayTimerRef.current = null;
      sleepingTransitionRef.current = false;
      if (!isCaptureActiveRef.current) return;
      closeWebSocketOnly();
      setStatus("sleeping");
    }, 350);
  }, [appendLog, closeWebSocketOnly, flushAudioBufferToWs, setStatus]);

  const handleAudioFrame = useCallback(
    (frame: Float32Array, sampleRate: number) => {
      if (!isCaptureActiveRef.current) return;
      const copy = new Float32Array(frame.length);
      copy.set(frame);

      const rms = computeRms(copy);
      const isVoice = rms >= vadThresholdRef.current;
      if (isVoice) {
        lastSpeechAtRef.current = Date.now();
      }

      const status = wsStatusRef.current;
      const ws = wsRef.current;

      if (
        status === "connected" &&
        ws &&
        ws.readyState === WebSocket.OPEN &&
        !sleepingTransitionRef.current
      ) {
        pcmBufferRef.current.push(copy);
        pcmSampleCountRef.current += copy.length;
        flushAudioBufferToWs(sampleRate, false);
        return;
      }

      // When sleeping or connecting/waking, keep a rolling pre-roll / handshake buffer
      pcmBufferRef.current.push(copy);
      pcmSampleCountRef.current += copy.length;

      const maxMs =
        status === "sleeping" ? SLEEP_PRE_ROLL_MS : WAKE_MAX_BUFFER_MS;
      const maxSamples = Math.round((sampleRate * maxMs) / 1000);
      while (
        pcmBufferRef.current.length > 1 &&
        pcmSampleCountRef.current > maxSamples
      ) {
        const removed = pcmBufferRef.current.shift();
        if (removed) {
          pcmSampleCountRef.current -= removed.length;
        }
      }

      if (status === "sleeping" && isVoice && !wakingRef.current) {
        void openWebSocketSession("wake");
      }
    },
    [flushAudioBufferToWs, openWebSocketSession]
  );

  const handleStartStreaming = async () => {
    if (
      wsStatus === "connecting" ||
      wsStatus === "connected" ||
      wsStatus === "sleeping"
    ) {
      return;
    }

    setErrorMsg(null);
    setSessionId(null);
    setChunksSent(0);
    setActiveWsSeconds(0);
    setSleepingSeconds(0);
    setPartialText("");
    setPartialLang(null);
    setTurnProbability(null);
    setStatus("connecting");

    try {
      if (typeof window === "undefined" || !navigator.mediaDevices) {
        throw new Error("Browser tidak mendukung MediaDevices API.");
      }

      if (sourceMode === "tab" || sourceMode === "mixed") {
        if (!navigator.mediaDevices.getDisplayMedia) {
          throw new Error(
            "Browser tidak mendukung pengambilan audio tab (getDisplayMedia)."
          );
        }
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          video: true,
        });
        const audioTracks = displayStream.getAudioTracks();
        const videoTracks = displayStream.getVideoTracks();
        if (audioTracks.length === 0) {
          for (const vt of videoTracks) vt.stop();
          throw new Error(
            'Audio tab tidak ditemukan. Pastikan mencentang "Share tab audio".'
          );
        }
        // Keep the video track alive until cleanup so Chromium does not stop
        // or mute the tab audio track.
        tabDisplayStreamRef.current = displayStream;
        tabStreamRef.current = new MediaStream(audioTracks);
      }

      if (sourceMode === "mic" || sourceMode === "mixed") {
        const audioConstraints: MediaTrackConstraints = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        };
        if (selectedDeviceId && selectedDeviceId !== "default") {
          audioConstraints.deviceId = { exact: selectedDeviceId };
        }
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      }

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      const mixerGain = audioCtx.createGain();
      mixerGain.gain.value = 1.0;

      if (micStreamRef.current) {
        const micSrc = audioCtx.createMediaStreamSource(micStreamRef.current);
        micSrc.connect(mixerGain);
      }
      if (tabStreamRef.current) {
        const tabSrc = audioCtx.createMediaStreamSource(tabStreamRef.current);
        tabSrc.connect(mixerGain);
      }

      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyserRef.current = analyser;
      mixerGain.connect(analyser);

      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;
      muteGainRef.current = muteGain;

      let workletAttached = false;
      if (
        typeof AudioWorkletNode !== "undefined" &&
        audioCtx.audioWorklet &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        let blobUrl: string | null = null;
        try {
          const blob = new Blob([WORKLET_PROCESSOR_CODE], {
            type: "application/javascript",
          });
          blobUrl = URL.createObjectURL(blob);
          await audioCtx.audioWorklet.addModule(blobUrl);
          const node = new AudioWorkletNode(audioCtx, WORKLET_PROCESSOR_NAME, {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          node.port.onmessage = (event: MessageEvent<Float32Array>) => {
            if (event.data instanceof Float32Array) {
              handleAudioFrame(event.data, audioCtx.sampleRate);
            }
          };
          mixerGain.connect(node);
          node.connect(muteGain);
          muteGain.connect(audioCtx.destination);
          workletNodeRef.current = node;
          workletAttached = true;
        } catch {
          workletAttached = false;
        } finally {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
        }
      }

      if (!workletAttached) {
        const proc = audioCtx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (ev: AudioProcessingEvent) => {
          handleAudioFrame(ev.inputBuffer.getChannelData(0), audioCtx.sampleRate);
        };
        mixerGain.connect(proc);
        proc.connect(muteGain);
        muteGain.connect(audioCtx.destination);
        processorNodeRef.current = proc;
      }

      isCaptureActiveRef.current = true;
      lastSpeechAtRef.current = Date.now();

      const levelBuf = new Float32Array(new ArrayBuffer(512 * 4));
      levelTimerRef.current = setInterval(() => {
        if (!analyserRef.current) return;
        analyserRef.current.getFloatTimeDomainData(levelBuf);
        const rms = computeRms(levelBuf);
        setAudioLevel(Math.min(1, rms * 4.5));
      }, 65);

      usageTimerRef.current = setInterval(() => {
        if (!isCaptureActiveRef.current) return;
        const st = wsStatusRef.current;
        if (st === "connected") {
          setActiveWsSeconds((s) => s + 1);
          if (
            autoSleepEnabledRef.current &&
            !sleepingTransitionRef.current &&
            Date.now() - lastSpeechAtRef.current >=
              autoSleepSecsRef.current * 1000
          ) {
            enterSleepMode();
          }
        } else if (st === "sleeping") {
          setSleepingSeconds((s) => s + 1);
        }
      }, 1000);

      await openWebSocketSession("start");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memulai streaming WebSocket.";
      setErrorMsg(msg);
      appendLog("info", "start_error", msg);
      await cleanupAll("error");
    }
  };

  const handleStopStreaming = async () => {
    const ws = wsRef.current;
    const audioCtx = audioCtxRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && audioCtx) {
      flushAudioBufferToWs(audioCtx.sampleRate, true);
      try {
        ws.send(JSON.stringify({ message_type: "commit" }));
      } catch {
        // ignore
      }
      appendLog("out", "commit", "Mengirim commit sebelum menutup koneksi");
    }
    await cleanupAll("disconnected");
  };

  const handleManualCommit = () => {
    const ws = wsRef.current;
    const audioCtx = audioCtxRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (audioCtx) {
      flushAudioBufferToWs(audioCtx.sampleRate, true);
    }
    ws.send(JSON.stringify({ message_type: "commit" }));
    appendLog("out", "commit", "Manual commit dikirim");
  };

  const handleClear = () => {
    setSegments([]);
    setWsLogs([]);
    setPartialText("");
    setPartialLang(null);
    setTurnProbability(null);
    setErrorMsg(null);
    seqCounterRef.current = 0;
    lastCommittedSegRef.current = null;
    lastCommittedTextRef.current = "";
    translatedIdsRef.current.clear();
  };

  const handleModelChange = (nextModel: ElevenLabsRealtimeModel) => {
    setSelectedModel(nextModel);
    if (nextModel !== "scribe_v3_live" && commitStrategy === "turn_prediction") {
      setCommitStrategy("vad");
    }
  };

  const isRunning =
    wsStatus === "connecting" ||
    wsStatus === "connected" ||
    wsStatus === "sleeping";

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3 sm:items-center">
          <Link
            href="/"
            className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            title="Kembali ke Dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-xl">
                Uji WebSocket Realtime STT
              </h1>
              <span className="font-mono-code rounded-md border border-[#c96a22]/30 bg-[#c96a22]/10 px-2 py-0.5 text-[11px] font-semibold text-[#c96a22] dark:text-[#e08238]">
                {selectedModel}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  wsStatus === "connected"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : wsStatus === "sleeping"
                      ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      : wsStatus === "connecting"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : wsStatus === "error"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsStatus === "connected"
                      ? "animate-pulse bg-emerald-500"
                      : wsStatus === "sleeping"
                        ? "bg-sky-500"
                        : wsStatus === "connecting"
                          ? "animate-pulse bg-amber-500"
                          : wsStatus === "error"
                            ? "bg-rose-500"
                            : "bg-zinc-400"
                  }`}
                />
                {wsStatus === "sleeping" ? "sleeping (0 kredit)" : wsStatus}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Streaming PCM 16kHz ke{" "}
              <span className="font-mono-code">
                wss://api.elevenlabs.io/v1/speech-to-text/realtime
              </span>
              {sessionId && (
                <span className="font-mono-code ml-2 text-zinc-400">
                  ({sessionId.slice(0, 12)}…)
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(activeWsSeconds > 0 || sleepingSeconds > 0) && (
            <div className="font-mono-code flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 tabular-nums">
              <span title="Durasi WebSocket aktif (terhitung kredit)">
                Aktif: {formatDuration(activeWsSeconds)}
              </span>
              <span className="text-zinc-300 dark:text-zinc-600">|</span>
              <span
                className="text-sky-700 dark:text-sky-400"
                title="Durasi Auto-Sleep (0 kredit)"
              >
                Hemat: {formatDuration(sleepingSeconds)}
              </span>
            </div>
          )}

          <Link
            href="/settings"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-zinc-400" />
            Pengaturan
          </Link>
        </div>
      </div>

      {/* Error banner */}
      {errorMsg && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 sm:text-sm">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
            aria-label="Tutup galat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Controls */}
        <section className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-5">
          {/* Audio Source */}
          <div>
            <p className="mb-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
              Sumber Audio
            </p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "mic", label: "Mikrofon", icon: Mic },
                  { id: "tab", label: "Audio Tab", icon: Monitor },
                  { id: "mixed", label: "Mic + Tab", icon: Volume2 },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = sourceMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    disabled={isRunning}
                    onClick={() => setSourceMode(id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? "border-[#c96a22] bg-[#c96a22]/10 text-[#c96a22] dark:text-[#e08238]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-600 hover:bg-[var(--bg-subtle)] dark:text-zinc-400"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {(sourceMode === "mic" || sourceMode === "mixed") && (
              <div className="mt-3 flex items-center gap-2">
                <select
                  value={selectedDeviceId}
                  disabled={isRunning}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none disabled:opacity-50 dark:text-zinc-100"
                >
                  {micDevices.length === 0 ? (
                    <option value="">Mikrofon Default</option>
                  ) : (
                    micDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Mikrofon ${i + 1}`}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => void refreshDevices()}
                  title="Muat ulang perangkat mikrofon"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-zinc-500 hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* VU Meter with threshold marker */}
            <div className="mt-3 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <Activity className="h-3 w-3" /> Level Audio
                </span>
                <span className="font-mono-code tabular-nums">
                  {chunksSent} chunk terkirim
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                <div
                  className="h-full rounded-full bg-[#c96a22] transition-all duration-75"
                  style={{ width: `${Math.round(audioLevel * 100)}%` }}
                />
                {autoSleepEnabled && (
                  <div
                    className="absolute inset-y-0 w-0.5 bg-sky-500/80"
                    style={{
                      left: `${Math.min(100, Math.round(vadThreshold * 4.5 * 100))}%`,
                    }}
                    title={`Ambang suara bangun: ${vadThreshold.toFixed(3)}`}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Realtime Options */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
            <div>
              <label
                htmlFor="ws-model"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Model WebSocket ElevenLabs
              </label>
              <select
                id="ws-model"
                disabled={isRunning}
                value={selectedModel}
                onChange={(e) =>
                  handleModelChange(e.target.value as ElevenLabsRealtimeModel)
                }
                className="font-mono-code mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none disabled:opacity-50 dark:text-zinc-100"
              >
                {ELEVENLABS_REALTIME_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {MODEL_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="commit-strategy"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Commit Strategy
              </label>
              <select
                id="commit-strategy"
                disabled={isRunning}
                value={commitStrategy}
                onChange={(e) =>
                  setCommitStrategy(e.target.value as RealtimeCommitStrategy)
                }
                className="font-mono-code mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none disabled:opacity-50 dark:text-zinc-100"
              >
                <option
                  value="turn_prediction"
                  disabled={selectedModel !== "scribe_v3_live"}
                >
                  turn_prediction (Khusus scribe_v3_live)
                </option>
                <option value="vad">vad (Auto-commit saat jeda hening)</option>
                <option value="manual">manual (Commit manual via tombol)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="ws-direction"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Bahasa / Arah Ucapan
              </label>
              <select
                id="ws-direction"
                disabled={isRunning}
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value as TranslationDirection)
                }
                className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none disabled:opacity-50 dark:text-zinc-100"
              >
                <option value="auto">
                  Auto (ID / Mandarin / EN
                  {selectedModel === "scribe_v3_live" ? " · multilang_mode" : ""})
                </option>
                <option value="id-to-zh">
                  Utama Bahasa Indonesia → 繁體中文 (ind + secondary zho/eng)
                </option>
                <option value="zh-to-id">
                  Utama Mandarin → Bahasa Indonesia (zho + secondary ind/eng)
                </option>
              </select>
            </div>

            {/* Auto-Sleep Controls */}
            <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSleepEnabled}
                  onChange={(e) => setAutoSleepEnabled(e.target.checked)}
                  className="mt-0.5 accent-[#c96a22]"
                />
                <span>
                  <strong className="inline-flex items-center gap-1 font-semibold text-zinc-800 dark:text-zinc-200">
                    <Moon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                    Auto-Sleep saat hening (hemat kredit)
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                    Menutup WebSocket otomatis saat tidak ada suara dan bangun
                    otomatis begitu pembicara mulai bicara lagi.
                  </span>
                </span>
              </label>

              {autoSleepEnabled && (
                <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border-subtle)] pt-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="auto-sleep-secs"
                      className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      Tidur setelah hening
                    </label>
                    <select
                      id="auto-sleep-secs"
                      value={autoSleepSecs}
                      onChange={(e) => setAutoSleepSecs(Number(e.target.value))}
                      className="font-mono-code mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
                    >
                      {AUTO_SLEEP_OPTIONS.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec} detik
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                      <label htmlFor="vad-wake-threshold">Ambang suara</label>
                      <span className="font-mono-code tabular-nums">
                        {vadThreshold.toFixed(3)}
                      </span>
                    </div>
                    <input
                      id="vad-wake-threshold"
                      type="range"
                      min={0.004}
                      max={0.06}
                      step={0.002}
                      value={vadThreshold}
                      onChange={(e) => setVadThreshold(Number(e.target.value))}
                      className="mt-2.5 w-full cursor-pointer accent-[#c96a22]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1 text-xs text-zinc-700 dark:text-zinc-300">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={useKeyterms}
                  onChange={(e) => setUseKeyterms(e.target.checked)}
                  className="mt-0.5 accent-[#c96a22]"
                />
                <span>
                  <span>Gunakan Kamus Istilah di ElevenLabs (keyterms · +20% kredit)</span>
                  <span className="block text-[11px] text-zinc-400 dark:text-zinc-500">
                    Biarkan nonaktif agar hemat 20%; terjemahan AI tetap pakai Kamus Istilah lokal.
                  </span>
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={filterBackgroundAudio}
                  onChange={(e) => setFilterBackgroundAudio(e.target.checked)}
                  className="accent-[#c96a22]"
                />
                <span>Filter suara latar (filter_background_audio)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={noVerbatim}
                  onChange={(e) => setNoVerbatim(e.target.checked)}
                  className="accent-[#c96a22]"
                />
                <span>Hapus kata pengisi / filler (no_verbatim)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={diarize}
                  onChange={(e) => setDiarize(e.target.checked)}
                  className="accent-[#c96a22]"
                />
                <span>Aktifkan identifikasi pembicara (diarize)</span>
              </label>
              <label className="flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoTranslate}
                  onChange={(e) => setAutoTranslate(e.target.checked)}
                  className="accent-[#c96a22]"
                />
                <span className="inline-flex items-center gap-1.5">
                  <Languages className="h-3.5 w-3.5 text-[#c96a22]" />
                  Terjemahkan otomatis hasil commit via AI Provider
                </span>
              </label>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-4">
            {!isRunning ? (
              <button
                type="button"
                onClick={() => void handleStartStreaming()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#c96a22] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#b35a17] cursor-pointer"
              >
                <Radio className="h-4 w-4" />
                Mulai Streaming WSS
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStopStreaming()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop Streaming
              </button>
            )}

            <button
              type="button"
              disabled={wsStatus !== "connected"}
              onClick={handleManualCommit}
              title="Kirim commit manual ke WebSocket"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-40 dark:text-zinc-300 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Commit
            </button>

            <button
              type="button"
              onClick={handleClear}
              title="Bersihkan hasil"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs font-medium text-zinc-500 transition-colors hover:bg-[var(--bg-subtle)] hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Right Live Output */}
        <section className="space-y-4 lg:col-span-7">
          {/* Partial Transcript Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Live Partial Transcript
                </span>
                {partialLang && (
                  <span className="font-mono-code rounded-md bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                    {partialLang}
                  </span>
                )}
              </div>
              {turnProbability !== null && (
                <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span>Turn prob:</span>
                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-150"
                      style={{
                        width: `${Math.min(100, Math.max(0, Math.round(turnProbability * 100)))}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono-code tabular-nums">
                    {Math.round(turnProbability * 100)}%
                  </span>
                </div>
              )}
            </div>

            <div className="min-h-[64px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
              {partialText ? (
                <span>{partialText}</span>
              ) : (
                <span className="text-zinc-400 dark:text-zinc-500">
                  {wsStatus === "connected"
                    ? "Mendengarkan... kata-kata akan muncul seketika di sini saat Anda berbicara."
                    : wsStatus === "sleeping"
                      ? "Mode Auto-Sleep aktif (0 kredit ElevenLabs). Mulai berbicara untuk menyambungkan kembali secara otomatis."
                      : 'Klik "Mulai Streaming WSS" dan mulai berbicara untuk melihat hasil realtime.'}
                </span>
              )}
            </div>
          </div>

          {/* Committed Segments Feed */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                Hasil Committed ({segments.length})
              </h2>
              <span className="text-[11px] text-zinc-400">
                Teks final per kalimat / giliran bicara
              </span>
            </div>

            {segments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-10 text-center text-xs text-zinc-400 dark:text-zinc-500">
                Belum ada segmen committed.
              </div>
            ) : (
              <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                {segments.map((seg) => (
                  <article
                    key={seg.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-code font-semibold text-zinc-700 dark:text-zinc-300">
                          #{seg.seq}
                        </span>
                        <span>{seg.createdAt}</span>
                        {seg.languageCode && (
                          <span className="font-mono-code rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px]">
                            {seg.languageCode}
                          </span>
                        )}
                        {seg.speakerId && (
                          <span className="font-mono-code rounded bg-[#c96a22]/10 px-1.5 py-0.5 text-[10px] text-[#c96a22] dark:text-[#e08238]">
                            {seg.speakerId}
                          </span>
                        )}
                      </div>
                      {seg.translationMeta && (
                        <span className="font-mono-code text-[10px] text-emerald-700 dark:text-emerald-400">
                          {seg.translationMeta}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
                      {seg.text}
                    </p>

                    {seg.translating && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-zinc-500">
                        <Loader2 className="h-3 w-3 animate-spin text-[#c96a22]" />
                        Menerjemahkan...
                      </div>
                    )}

                    {seg.translationError && (
                      <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                        {seg.translationError}
                      </p>
                    )}

                    {(seg.textId || seg.textZhTw) && (
                      <div className="mt-2.5 space-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs">
                        {seg.textId && (
                          <p className="text-zinc-700 dark:text-zinc-300">
                            <span className="font-semibold text-zinc-500">
                              ID:
                            </span>{" "}
                            {seg.textId}
                          </p>
                        )}
                        {seg.textZhTw && (
                          <p className="font-zh text-sm text-zinc-900 dark:text-zinc-100">
                            <span className="font-sans text-xs font-semibold text-zinc-500">
                              繁中:
                            </span>{" "}
                            {seg.textZhTw}
                          </p>
                        )}
                        {seg.pinyin && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {seg.pinyin}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Collapsible WS Event Log */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() => setLogsOpen((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-zinc-400" />
                Log Event WebSocket ({wsLogs.length})
              </span>
              {logsOpen ? (
                <ChevronUp className="h-4 w-4 text-zinc-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-400" />
              )}
            </button>

            {logsOpen && (
              <div className="max-h-56 overflow-y-auto border-t border-[var(--border-subtle)] px-4 py-3">
                {wsLogs.length === 0 ? (
                  <p className="text-xs text-zinc-400">Belum ada event.</p>
                ) : (
                  <ul className="font-mono-code space-y-1 text-[11px]">
                    {wsLogs.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-start gap-2 text-zinc-600 dark:text-zinc-400"
                      >
                        <span className="shrink-0 text-zinc-400">
                          {log.time}
                        </span>
                        <span
                          className={`shrink-0 rounded px-1 ${
                            log.dir === "in"
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              : log.dir === "out"
                                ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                : "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400"
                          }`}
                        >
                          {log.dir}
                        </span>
                        <span className="shrink-0 font-semibold text-zinc-800 dark:text-zinc-200">
                          {log.type}
                        </span>
                        <span className="break-all">{log.summary}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
