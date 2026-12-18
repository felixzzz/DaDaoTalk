import type { AudioChannelHint, TranslationDirection } from "@/db/schema";
import {
  ELEVENLABS_REALTIME_MODEL,
  buildRealtimeScribeWsUrl,
  type ElevenLabsRealtimeModel,
} from "@/lib/stt/elevenlabs-realtime";
import {
  GEMINI_LIVE_SESSION_ROTATE_MS,
  appendGeminiTranscriptionChunk,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveWsUrl,
  parseGeminiLivePayload,
} from "@/lib/stt/gemini-live";
import { encodePcm16kMonoBytes, uint8ArrayToBase64 } from "./wav-encoder";

export type RealtimeTransport =
  | "elevenlabs_wss"
  | "google_chirp_grpc"
  | "gemini_live";
export type RealtimeConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "sleeping"
  | "error";

export interface RealtimeCommittedPayload {
  text: string;
  languageCode?: string;
  speakerHint?: string;
  audioChannel: AudioChannelHint;
  sttSource: RealtimeTransport;
}

export interface RealtimeSttSessionOptions {
  transport: RealtimeTransport;
  direction: TranslationDirection;
  elevenlabsModel?: ElevenLabsRealtimeModel;
  useKeyterms?: boolean;
  googleChirpGrpcProxyUrl?: string;
  googleChirpUsePhraseSet?: boolean;
  geminiLiveModel?: string;
  autoSleepEnabled?: boolean;
  autoSleepSecs?: number;
  vadRmsThreshold?: number;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
  onPartial?: (text: string, languageCode?: string) => void;
  onCommitted: (payload: RealtimeCommittedPayload) => void;
  onError?: (message: string) => void;
  onFallbackNeeded?: (reason: string) => void;
}

interface ScribeWord {
  type?: string;
  speaker_id?: string;
  speakerId?: string;
}

const TARGET_CHUNK_MS = 200;
const SLEEP_PRE_ROLL_MS = 300;
const WAKE_MAX_BUFFER_MS = 3000;
const DEFAULT_AUTO_SLEEP_SECS = 8;
const DEFAULT_VAD_THRESHOLD = 0.015;
const DEFAULT_GRPC_PROXY_URL = "ws://localhost:3001";
const GEMINI_QUIET_COMMIT_MS = 1200;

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

async function decodeWsMessageData(data: unknown): Promise<string | null> {
  if (typeof data === "string") return data;
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    return await data.text();
  }
  if (data instanceof ArrayBuffer) {
    return new TextDecoder().decode(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new TextDecoder().decode(data);
  }
  return null;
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

export class RealtimeSttSession {
  private readonly options: RealtimeSttSessionOptions;
  private direction: TranslationDirection;
  private vadRmsThreshold: number;
  private readonly autoSleepEnabled: boolean;
  private readonly autoSleepSecs: number;

  private status: RealtimeConnectionStatus = "idle";
  private ws: WebSocket | null = null;
  private active = false;
  private hasConnectedOnce = false;
  private manualCloseWs = false;
  private waking = false;
  private sleepingTransition = false;
  private rotatingGemini = false;
  private lastSpeechAt = 0;
  private geminiSessionOpenedAt = 0;
  private lastSampleRate = 16000;
  private lastAudioChannel: AudioChannelHint = "unknown";
  private lastCommittedText = "";
  private needsPreviousText = false;
  private lastElevenLabsCommittedText: string | null = null;

  private geminiInputBuffer = "";
  private geminiCommitTimer: ReturnType<typeof setTimeout> | null = null;

  private pcmBuffer: Float32Array[] = [];
  private pcmSampleCount = 0;
  private sleepCheckTimer: ReturnType<typeof setInterval> | null = null;
  private sleepDelayTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: RealtimeSttSessionOptions) {
    this.options = options;
    this.direction = options.direction;
    this.vadRmsThreshold = options.vadRmsThreshold ?? DEFAULT_VAD_THRESHOLD;
    this.autoSleepEnabled = options.autoSleepEnabled ?? true;
    this.autoSleepSecs = Math.max(
      3,
      options.autoSleepSecs ?? DEFAULT_AUTO_SLEEP_SECS
    );
  }

  public getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  public updateDirection(direction: TranslationDirection): void {
    this.direction = direction;
  }

  public updateVadThreshold(threshold: number): void {
    this.vadRmsThreshold = Math.max(0.002, threshold);
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    this.status = next;
    this.options.onStatusChange?.(next);
  }

  public async start(): Promise<void> {
    if (this.active) return;
    this.active = true;
    this.hasConnectedOnce = false;
    this.rotatingGemini = false;
    this.geminiSessionOpenedAt = 0;
    this.lastSpeechAt = Date.now();

    if (
      this.autoSleepEnabled ||
      this.options.transport === "gemini_live"
    ) {
      this.sleepCheckTimer = setInterval(() => {
        if (!this.active) return;

        if (
          this.autoSleepEnabled &&
          this.status === "connected" &&
          !this.sleepingTransition &&
          Date.now() - this.lastSpeechAt >= this.autoSleepSecs * 1000
        ) {
          this.enterSleepMode();
          return;
        }

        if (
          this.options.transport === "gemini_live" &&
          this.status === "connected" &&
          !this.sleepingTransition &&
          !this.rotatingGemini &&
          this.geminiSessionOpenedAt > 0 &&
          Date.now() - this.geminiSessionOpenedAt >=
            GEMINI_LIVE_SESSION_ROTATE_MS
        ) {
          void this.rotateGeminiLiveSession();
        }
      }, 1000);
    }

    await this.openConnection("start");
  }

  public async stop(): Promise<void> {
    if (!this.active && !this.ws) return;
    this.active = false;
    this.waking = false;
    this.sleepingTransition = false;
    this.rotatingGemini = false;

    if (this.sleepCheckTimer) {
      clearInterval(this.sleepCheckTimer);
      this.sleepCheckTimer = null;
    }

    this.commitGeminiBuffer();

    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      this.flushPcmBuffer(this.lastSampleRate, true);
      try {
        if (this.options.transport === "elevenlabs_wss") {
          ws.send(JSON.stringify({ message_type: "commit" }));
        } else if (this.options.transport === "gemini_live") {
          ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } else {
          ws.send(JSON.stringify({ type: "stop" }));
        }
      } catch {
        // ignore close send errors
      }
    }

    this.closeWebSocketOnly();
    this.pcmBuffer = [];
    this.pcmSampleCount = 0;
    this.options.onPartial?.("");
    this.setStatus("idle");
  }

  public feedFrame(
    frame: Float32Array,
    sampleRate: number,
    meta: { rms: number; audioChannel: AudioChannelHint }
  ): void {
    if (!this.active) return;
    this.lastSampleRate = sampleRate;

    const copy = new Float32Array(frame.length);
    copy.set(frame);

    const isVoice = meta.rms >= this.vadRmsThreshold;
    if (isVoice) {
      this.lastSpeechAt = Date.now();
      this.lastAudioChannel = meta.audioChannel;
    } else if (this.lastAudioChannel === "unknown") {
      this.lastAudioChannel = meta.audioChannel;
    }

    if (
      this.status === "connected" &&
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      !this.sleepingTransition
    ) {
      this.pcmBuffer.push(copy);
      this.pcmSampleCount += copy.length;
      this.flushPcmBuffer(sampleRate, false);
      return;
    }

    this.pcmBuffer.push(copy);
    this.pcmSampleCount += copy.length;

    const maxMs =
      this.status === "sleeping" ? SLEEP_PRE_ROLL_MS : WAKE_MAX_BUFFER_MS;
    const maxSamples = Math.round((sampleRate * maxMs) / 1000);
    while (this.pcmBuffer.length > 1 && this.pcmSampleCount > maxSamples) {
      const removed = this.pcmBuffer.shift();
      if (removed) {
        this.pcmSampleCount -= removed.length;
      }
    }

    if (this.status === "sleeping" && isVoice && !this.waking) {
      void this.openConnection("wake");
    }
  }

  private clearGeminiCommitTimer(): void {
    if (this.geminiCommitTimer) {
      clearTimeout(this.geminiCommitTimer);
      this.geminiCommitTimer = null;
    }
  }

  private commitGeminiBuffer(): void {
    this.clearGeminiCommitTimer();
    const text = this.geminiInputBuffer.trim();
    this.geminiInputBuffer = "";
    this.options.onPartial?.("");
    if (!text) return;

    this.lastCommittedText = text;
    this.options.onCommitted({
      text,
      audioChannel: this.lastAudioChannel,
      sttSource: "gemini_live",
    });
  }

  private scheduleGeminiCommit(): void {
    this.clearGeminiCommitTimer();
    this.geminiCommitTimer = setTimeout(() => {
      this.geminiCommitTimer = null;
      this.commitGeminiBuffer();
    }, GEMINI_QUIET_COMMIT_MS);
  }

  private async rotateGeminiLiveSession(): Promise<void> {
    if (
      !this.active ||
      this.options.transport !== "gemini_live" ||
      this.rotatingGemini ||
      this.sleepingTransition
    ) {
      return;
    }

    this.rotatingGemini = true;
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      this.flushPcmBuffer(this.lastSampleRate, true);
      try {
        ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
      } catch {
        // ignore
      }
    }

    this.commitGeminiBuffer();
    this.closeWebSocketOnly();
    await this.openConnection("rotate");
  }

  private closeWebSocketOnly(): void {
    if (this.sleepDelayTimer) {
      clearTimeout(this.sleepDelayTimer);
      this.sleepDelayTimer = null;
    }
    const ws = this.ws;
    if (ws) {
      this.manualCloseWs = true;
      this.ws = null;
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
  }

  private enterSleepMode(): void {
    if (this.sleepingTransition || this.status !== "connected" || !this.active) {
      return;
    }

    this.sleepingTransition = true;
    this.commitGeminiBuffer();

    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      this.flushPcmBuffer(this.lastSampleRate, true);
      try {
        if (this.options.transport === "elevenlabs_wss") {
          ws.send(JSON.stringify({ message_type: "commit" }));
        } else if (this.options.transport === "gemini_live") {
          ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } else {
          ws.send(JSON.stringify({ type: "commit" }));
        }
      } catch {
        // ignore
      }
    }

    this.sleepDelayTimer = setTimeout(() => {
      this.sleepDelayTimer = null;
      this.sleepingTransition = false;
      if (!this.active) return;
      this.commitGeminiBuffer();
      this.closeWebSocketOnly();
      this.options.onPartial?.("");
      this.setStatus("sleeping");
    }, 350);
  }

  private flushPcmBuffer(sampleRate: number, force: boolean): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (this.pcmSampleCount === 0) return;

    const minSamples = Math.round((sampleRate * TARGET_CHUNK_MS) / 1000);
    if (!force && this.pcmSampleCount < minSamples) return;

    const merged = concatFloat32(this.pcmBuffer);
    this.pcmBuffer = [];
    this.pcmSampleCount = 0;

    const pcmBytes = encodePcm16kMonoBytes(merged, sampleRate);
    if (pcmBytes.byteLength === 0) return;

    const base64 = uint8ArrayToBase64(pcmBytes);

    if (this.options.transport === "elevenlabs_wss") {
      const payload: Record<string, unknown> = {
        message_type: "input_audio_chunk",
        audio_base_64: base64,
        commit: false,
        sample_rate: 16000,
      };
      if (this.needsPreviousText && this.lastCommittedText) {
        payload.previous_text = this.lastCommittedText.slice(-50);
        this.needsPreviousText = false;
      }
      ws.send(JSON.stringify(payload));
    } else if (this.options.transport === "gemini_live") {
      ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              data: base64,
              mimeType: "audio/pcm;rate=16000",
            },
          },
        })
      );
    } else {
      ws.send(
        JSON.stringify({
          type: "audio",
          audioBase64: base64,
        })
      );
    }
  }

  private async openConnection(
    reason: "start" | "wake" | "rotate"
  ): Promise<void> {
    if (this.waking) return;
    if ((reason === "wake" || reason === "rotate") && !this.active) return;

    this.waking = true;
    this.manualCloseWs = false;
    this.sleepingTransition = false;
    this.setStatus("connecting");

    try {
      if (this.options.transport === "elevenlabs_wss") {
        await this.openElevenLabsWs(reason === "wake" ? "wake" : "start");
      } else if (this.options.transport === "gemini_live") {
        await this.openGeminiLiveWs(reason);
      } else {
        await this.openGoogleChirpWs(reason === "wake" ? "wake" : "start");
      }
    } catch (err) {
      this.waking = false;
      this.rotatingGemini = false;
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal membuka koneksi streaming STT.";
      if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
        this.active = false;
        this.setStatus("error");
        this.options.onFallbackNeeded(msg);
        return;
      }
      this.setStatus("error");
      this.options.onError?.(msg);
    }
  }

  private async openGeminiLiveWs(
    reason: "start" | "wake" | "rotate"
  ): Promise<void> {
    const res = await fetch("/api/stt/gemini-live/token", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token) {
      throw new Error(
        data?.error || "Gagal membuat ephemeral token Gemini Live."
      );
    }
    if (!this.active) {
      this.waking = false;
      this.rotatingGemini = false;
      return;
    }

    const wsUrl = buildGeminiLiveWsUrl(String(data.token));
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    const model =
      (this.options.geminiLiveModel ?? "").trim() ||
      (typeof data.model === "string" ? data.model : undefined);
    const glossaryHints = Array.isArray(data.glossaryHints)
      ? (data.glossaryHints as string[])
      : undefined;

    ws.onopen = () => {
      ws.send(
        JSON.stringify(
          buildGeminiLiveSetupMessage({
            model,
            direction: this.direction,
            glossaryHints,
          })
        )
      );
    };

    ws.onmessage = async (event: MessageEvent) => {
      const rawText = await decodeWsMessageData(event.data);
      if (!rawText) return;

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        return;
      }

      const parsed = parseGeminiLivePayload(payload);

      if (parsed.errorMessage) {
        this.waking = false;
        this.rotatingGemini = false;
        if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
          this.closeWebSocketOnly();
          this.active = false;
          this.setStatus("error");
          this.options.onFallbackNeeded(parsed.errorMessage);
          return;
        }
        this.setStatus("error");
        this.options.onError?.(`Gemini Live WS: ${parsed.errorMessage}`);
        return;
      }

      if (parsed.setupComplete) {
        this.waking = false;
        this.rotatingGemini = false;
        this.hasConnectedOnce = true;
        this.geminiSessionOpenedAt = Date.now();
        this.lastSpeechAt = Date.now();
        this.needsPreviousText = reason === "wake";
        this.setStatus("connected");
        this.flushPcmBuffer(this.lastSampleRate, true);
      }

      if (parsed.inputTranscriptText) {
        this.geminiInputBuffer = appendGeminiTranscriptionChunk(
          this.geminiInputBuffer,
          parsed.inputTranscriptText
        );
        if (this.geminiInputBuffer) {
          this.options.onPartial?.(this.geminiInputBuffer);
          this.scheduleGeminiCommit();
        }
      }

      if (
        parsed.inputTranscriptFinished ||
        parsed.turnComplete ||
        parsed.generationComplete ||
        parsed.interrupted
      ) {
        this.commitGeminiBuffer();
      }

      if (parsed.goAwayTimeLeft) {
        this.commitGeminiBuffer();
        if (this.active && !this.rotatingGemini && !this.sleepingTransition) {
          void this.rotateGeminiLiveSession();
        }
      }
    };

    ws.onerror = () => {
      if (this.manualCloseWs) return;
      this.waking = false;
      this.rotatingGemini = false;
      const msg = "Koneksi WebSocket Gemini Live terputus.";
      if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
        this.closeWebSocketOnly();
        this.active = false;
        this.setStatus("error");
        this.options.onFallbackNeeded(msg);
        return;
      }
      this.setStatus("error");
      this.options.onError?.(msg);
    };

    ws.onclose = (ev) => {
      this.waking = false;
      this.rotatingGemini = false;
      if (this.manualCloseWs) return;
      this.commitGeminiBuffer();
      if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
        this.active = false;
        this.setStatus("error");
        this.options.onFallbackNeeded(
          `Gemini Live WS ditutup sebelum siap (code ${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`
        );
        return;
      }
      if (this.active && ev.code !== 1000) {
        this.setStatus("error");
        this.options.onError?.(
          `WebSocket Gemini Live ditutup (code ${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`
        );
      }
    };
  }

  private async openElevenLabsWs(reason: "start" | "wake"): Promise<void> {
    const res = await fetch("/api/stt/elevenlabs/token", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.token) {
      throw new Error(
        data?.error || "Gagal membuat single-use token ElevenLabs."
      );
    }
    if (!this.active) {
      this.waking = false;
      return;
    }

    const modelId = this.options.elevenlabsModel ?? ELEVENLABS_REALTIME_MODEL;
    const dir = this.direction;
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
      token: String(data.token),
      modelId,
      commitStrategy:
        modelId === "scribe_v3_live" ? "turn_prediction" : "vad",
      ...langOptions,
      includeTimestamps: true,
      includeLanguageDetection: true,
      noVerbatim: true,
      filterBackgroundAudio: true,
      keyterms:
        this.options.useKeyterms && Array.isArray(data.keyterms)
          ? data.keyterms
          : undefined,
    });

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.waking = false;
      this.hasConnectedOnce = true;
      this.lastSpeechAt = Date.now();
      this.needsPreviousText = reason === "wake";
      this.setStatus("connected");
      this.flushPcmBuffer(this.lastSampleRate, true);
    };

    ws.onmessage = (event: MessageEvent) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const msgType = String(payload.message_type ?? "");
      if (msgType === "partial_transcript") {
        const text = typeof payload.text === "string" ? payload.text : "";
        const lang =
          typeof payload.language_code === "string"
            ? payload.language_code
            : undefined;
        this.options.onPartial?.(text, lang);
        return;
      }

      if (msgType === "committed_transcript") {
        const text =
          typeof payload.text === "string" ? payload.text.trim() : "";
        this.options.onPartial?.("");
        if (!text) return;
        this.lastCommittedText = text;
        this.lastElevenLabsCommittedText = text;
        this.options.onCommitted({
          text,
          audioChannel: this.lastAudioChannel,
          sttSource: "elevenlabs_wss",
        });
        return;
      }

      if (msgType === "committed_transcript_with_timestamps") {
        const text =
          typeof payload.text === "string" ? payload.text.trim() : "";
        const lang =
          typeof payload.language_code === "string"
            ? payload.language_code
            : undefined;
        const speakerHint = getDominantSpeakerFromWords(payload.words);
        if (!text) return;
        if (this.lastElevenLabsCommittedText === text) {
          this.lastElevenLabsCommittedText = null;
          return;
        }
        this.lastCommittedText = text;
        this.options.onCommitted({
          text,
          languageCode: lang,
          speakerHint,
          audioChannel: this.lastAudioChannel,
          sttSource: "elevenlabs_wss",
        });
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
        this.options.onError?.(`ElevenLabs WS (${msgType}): ${errDetail}`);
        if (msgType === "invalid_request" || msgType === "auth_error") {
          void this.stop();
        }
      }
    };

    ws.onerror = () => {
      if (this.manualCloseWs) return;
      this.waking = false;
      this.setStatus("error");
      this.options.onError?.("Koneksi WebSocket ElevenLabs terputus.");
    };

    ws.onclose = (ev) => {
      this.waking = false;
      if (this.manualCloseWs) return;
      if (this.active && ev.code !== 1000) {
        this.setStatus("error");
        this.options.onError?.(
          `WebSocket ElevenLabs ditutup (code ${ev.code}${ev.reason ? `: ${ev.reason}` : ""}).`
        );
      }
    };
  }

  private async openGoogleChirpWs(reason: "start" | "wake"): Promise<void> {
    const proxyUrl =
      (this.options.googleChirpGrpcProxyUrl ?? "").trim() ||
      DEFAULT_GRPC_PROXY_URL;

    const ws = new WebSocket(proxyUrl);
    this.ws = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: "start",
          direction: this.direction,
          usePhraseSet: this.options.googleChirpUsePhraseSet ?? true,
        })
      );
    };

    ws.onmessage = (event: MessageEvent) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(payload.type ?? "");
      if (type === "started") {
        this.waking = false;
        this.hasConnectedOnce = true;
        this.lastSpeechAt = Date.now();
        this.needsPreviousText = reason === "wake";
        this.setStatus("connected");
        this.flushPcmBuffer(this.lastSampleRate, true);
        return;
      }

      if (type === "partial") {
        const text = typeof payload.text === "string" ? payload.text : "";
        const lang =
          typeof payload.languageCode === "string"
            ? payload.languageCode
            : undefined;
        this.options.onPartial?.(text, lang);
        return;
      }

      if (type === "committed") {
        const text =
          typeof payload.text === "string" ? payload.text.trim() : "";
        const lang =
          typeof payload.languageCode === "string"
            ? payload.languageCode
            : undefined;
        this.options.onPartial?.("");
        if (!text) return;
        this.lastCommittedText = text;
        this.options.onCommitted({
          text,
          languageCode: lang,
          audioChannel: this.lastAudioChannel,
          sttSource: "google_chirp_grpc",
        });
        return;
      }

      if (type === "error") {
        const msg =
          typeof payload.message === "string"
            ? payload.message
            : "Google Chirp gRPC error.";
        this.waking = false;
        if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
          this.closeWebSocketOnly();
          this.active = false;
          this.setStatus("error");
          this.options.onFallbackNeeded(msg);
          return;
        }
        this.setStatus("error");
        this.options.onError?.(msg);
      }
    };

    ws.onerror = () => {
      if (this.manualCloseWs) return;
      this.waking = false;
      const msg = `Tidak dapat terhubung ke proxy Google Chirp gRPC di ${proxyUrl}.`;
      if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
        this.closeWebSocketOnly();
        this.active = false;
        this.setStatus("error");
        this.options.onFallbackNeeded(msg);
        return;
      }
      this.setStatus("error");
      this.options.onError?.(msg);
    };

    ws.onclose = (ev) => {
      this.waking = false;
      if (this.manualCloseWs) return;
      if (!this.hasConnectedOnce && this.options.onFallbackNeeded) {
        this.active = false;
        this.setStatus("error");
        this.options.onFallbackNeeded(
          `Proxy Google Chirp gRPC tidak merespons (code ${ev.code}).`
        );
        return;
      }
      if (this.active && ev.code !== 1000) {
        this.setStatus("error");
        this.options.onError?.(
          `Proxy Google Chirp gRPC terputus (code ${ev.code}).`
        );
      }
    };
  }
}
