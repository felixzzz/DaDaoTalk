import type { AudioChannelHint } from "@/db/schema";
import { encodeWav16kMono } from "./wav-encoder";

export type AudioSourceMode = "mic" | "tab" | "mixed";
export type LatencyPresetKey = "fast" | "balanced" | "mimbar";

export const LATENCY_PRESETS: Record<
  LatencyPresetKey,
  {
    label: string;
    desc: string;
    vadSilenceMs: number;
    vadMaxChunkMs: number;
  }
> = {
  fast: {
    label: "Cepat",
    desc: "550ms jeda / 4.2s maks",
    vadSilenceMs: 550,
    vadMaxChunkMs: 4200,
  },
  balanced: {
    label: "Seimbang",
    desc: "750ms jeda / 5.5s maks",
    vadSilenceMs: 750,
    vadMaxChunkMs: 5500,
  },
  mimbar: {
    label: "Mimbar",
    desc: "1100ms jeda / 7.5s maks",
    vadSilenceMs: 1100,
    vadMaxChunkMs: 7500,
  },
};

export interface AudioLevels {
  mic: number;
  tab: number;
  mixed: number;
}

export interface AudioChunkMeta {
  audioChannel: AudioChannelHint;
  durationMs: number;
  micAvgRms: number;
  tabAvgRms: number;
}

export interface AudioCaptureOptions {
  sourceMode: AudioSourceMode;
  micDeviceId?: string;
  vadSilenceMs?: number;
  vadMaxChunkMs?: number;
  rmsThreshold?: number;
  minSpeechMs?: number;
  rawFrameMode?: boolean;
  onRawFrame?: (
    frame: Float32Array,
    sampleRate: number,
    meta: { rms: number; audioChannel: AudioChannelHint }
  ) => void;
  onChunk: (blob: Blob, meta: AudioChunkMeta) => void;
  onLevel?: (levels: AudioLevels) => void;
  onError?: (message: string) => void;
  onStateChange?: (state: "idle" | "starting" | "recording" | "stopped") => void;
}

export interface VadConfig {
  vadSilenceMs?: number;
  vadMaxChunkMs?: number;
  rmsThreshold?: number;
  minSpeechMs?: number;
  preRollMs?: number;
}

const DEFAULT_VAD_SILENCE_MS = 900;
const DEFAULT_VAD_MAX_CHUNK_MS = 7000;
const DEFAULT_RMS_THRESHOLD = 0.015;
const DEFAULT_MIN_SPEECH_MS = 350;
const PRE_ROLL_MS = 250;
const PROCESSOR_BUFFER_SIZE = 4096;
const WORKLET_PROCESSOR_NAME = "dadaotalk-pcm-capture";
const WORKLET_FRAME_SIZE = 2048;

export function determineAudioChannel(
  sourceMode: AudioSourceMode,
  micAvgRms: number,
  tabAvgRms: number
): AudioChannelHint {
  if (sourceMode === "mic") return "mic";
  if (sourceMode === "tab") return "tab";
  if (micAvgRms > tabAvgRms * 1.5 && micAvgRms > 0.006) return "mic";
  if (tabAvgRms > micAvgRms * 1.5 && tabAvgRms > 0.006) return "tab";
  return "mixed";
}

const WORKLET_PROCESSOR_CODE = `
class DaDaoTalkPcmCaptureProcessor extends AudioWorkletProcessor {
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
registerProcessor("${WORKLET_PROCESSOR_NAME}", DaDaoTalkPcmCaptureProcessor);
`;

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / samples.length);
}

function readAnalyserRms(
  analyser: AnalyserNode | null,
  buf: Float32Array<ArrayBuffer>
): number {
  if (!analyser) return 0;
  analyser.getFloatTimeDomainData(buf);
  return computeRms(buf);
}

function readAnalyserLevel(
  analyser: AnalyserNode | null,
  buf: Float32Array<ArrayBuffer>
): number {
  const rms = readAnalyserRms(analyser, buf);
  // Scale RMS into a visually responsive 0..1 range
  return Math.min(1, rms * 4.5);
}

function concatFloat32Arrays(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (const c of chunks) {
    totalLength += c.length;
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

export class VadStateMachine {
  private vadSilenceMs: number;
  private vadMaxChunkMs: number;
  private rmsThreshold: number;
  private minSpeechMs: number;
  private preRollMs: number;

  private preRollChunks: Float32Array[] = [];
  private preRollSamples = 0;
  private activeChunks: Float32Array[] = [];
  private activeSamples = 0;
  private speechSamples = 0;
  private isSpeaking = false;
  private silenceAccumMs = 0;

  constructor(config?: VadConfig) {
    this.vadSilenceMs = config?.vadSilenceMs ?? DEFAULT_VAD_SILENCE_MS;
    this.vadMaxChunkMs = config?.vadMaxChunkMs ?? DEFAULT_VAD_MAX_CHUNK_MS;
    this.rmsThreshold = config?.rmsThreshold ?? DEFAULT_RMS_THRESHOLD;
    this.minSpeechMs = config?.minSpeechMs ?? DEFAULT_MIN_SPEECH_MS;
    this.preRollMs = config?.preRollMs ?? PRE_ROLL_MS;
  }

  public getRmsThreshold(): number {
    return this.rmsThreshold;
  }

  public isCurrentlySpeaking(): boolean {
    return this.isSpeaking;
  }

  public updateConfig(config: {
    vadSilenceMs?: number;
    vadMaxChunkMs?: number;
    rmsThreshold?: number;
    minSpeechMs?: number;
  }): void {
    if (config.vadSilenceMs !== undefined) {
      this.vadSilenceMs = Math.max(300, config.vadSilenceMs);
    }
    if (config.vadMaxChunkMs !== undefined) {
      this.vadMaxChunkMs = Math.max(2000, config.vadMaxChunkMs);
    }
    if (config.rmsThreshold !== undefined) {
      this.rmsThreshold = Math.max(0.002, config.rmsThreshold);
    }
    if (config.minSpeechMs !== undefined) {
      this.minSpeechMs = Math.max(0, config.minSpeechMs);
    }
  }

  public processFrame(frame: Float32Array, sampleRate: number): Float32Array | null {
    const copy = new Float32Array(frame.length);
    copy.set(frame);

    const rms = computeRms(copy);
    const frameDurationMs = (copy.length / sampleRate) * 1000;
    const isVoiceFrame = rms >= this.rmsThreshold;

    if (!this.isSpeaking) {
      if (isVoiceFrame) {
        this.isSpeaking = true;
        this.silenceAccumMs = 0;
        // Prepend pre-roll so initial syllables are preserved
        this.activeChunks = [...this.preRollChunks, copy];
        this.activeSamples = this.preRollSamples + copy.length;
        this.speechSamples = copy.length;
        this.preRollChunks = [];
        this.preRollSamples = 0;
      } else {
        // Maintain rolling pre-roll buffer
        this.preRollChunks.push(copy);
        this.preRollSamples += copy.length;
        const maxPreRollSamples = Math.round((this.preRollMs / 1000) * sampleRate);
        while (
          this.preRollChunks.length > 1 &&
          this.preRollSamples > maxPreRollSamples
        ) {
          const removed = this.preRollChunks.shift();
          if (removed) {
            this.preRollSamples -= removed.length;
          }
        }
      }
      return null;
    }

    // Currently in an active speech segment
    this.activeChunks.push(copy);
    this.activeSamples += copy.length;

    if (isVoiceFrame) {
      this.speechSamples += copy.length;
      this.silenceAccumMs = 0;
    } else {
      this.silenceAccumMs += frameDurationMs;
    }

    const totalDurationMs = (this.activeSamples / sampleRate) * 1000;
    const speechDurationMs = (this.speechSamples / sampleRate) * 1000;

    const hitSilenceCutoff = this.silenceAccumMs >= this.vadSilenceMs;
    const hitMaxChunkCutoff = totalDurationMs >= this.vadMaxChunkMs;

    if (hitSilenceCutoff || hitMaxChunkCutoff) {
      let emitted: Float32Array | null = null;
      if (speechDurationMs >= this.minSpeechMs) {
        emitted = concatFloat32Arrays(this.activeChunks);
      }
      this.reset();
      return emitted;
    }

    return null;
  }

  public flush(sampleRate: number): Float32Array | null {
    const speechDurationMs = (this.speechSamples / sampleRate) * 1000;
    let emitted: Float32Array | null = null;
    if (this.activeChunks.length > 0 && speechDurationMs >= this.minSpeechMs) {
      emitted = concatFloat32Arrays(this.activeChunks);
    }
    this.reset();
    return emitted;
  }

  public reset(): void {
    this.preRollChunks = [];
    this.preRollSamples = 0;
    this.activeChunks = [];
    this.activeSamples = 0;
    this.speechSamples = 0;
    this.isSpeaking = false;
    this.silenceAccumMs = 0;
  }
}

export class AudioCaptureEngine {
  private options: AudioCaptureOptions;
  private vad: VadStateMachine;

  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private tabStream: MediaStream | null = null;
  private tabDisplayStream: MediaStream | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private tabAnalyser: AnalyserNode | null = null;
  private mixedAnalyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private muteGainNode: GainNode | null = null;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private micRmsAccum = 0;
  private tabRmsAccum = 0;
  private rmsSampleCount = 0;
  private chunkRmsBuf = new Float32Array(new ArrayBuffer(512 * 4));

  constructor(options: AudioCaptureOptions) {
    this.options = options;
    this.vad = new VadStateMachine({
      vadSilenceMs: options.vadSilenceMs,
      vadMaxChunkMs: options.vadMaxChunkMs,
      rmsThreshold: options.rmsThreshold,
      minSpeechMs: options.minSpeechMs,
    });
  }

  public isRunning(): boolean {
    return this.running;
  }

  public getActiveStreams(): MediaStream[] {
    return [this.micStream, this.tabStream].filter(
      (s): s is MediaStream => s !== null
    );
  }

  public getRmsThreshold(): number {
    return this.vad.getRmsThreshold();
  }

  public updateVadConfig(config: {
    vadSilenceMs?: number;
    vadMaxChunkMs?: number;
    rmsThreshold?: number;
  }): void {
    this.vad.updateConfig(config);
  }

  public async start(): Promise<void> {
    if (this.running) return;
    this.options.onStateChange?.("starting");

    if (typeof window === "undefined" || !navigator.mediaDevices) {
      const msg = "Browser tidak mendukung pengambilan audio (MediaDevices API).";
      this.options.onError?.(msg);
      this.options.onStateChange?.("idle");
      throw new Error(msg);
    }

    try {
      const mode = this.options.sourceMode;

      // 1. Acquire streams (tab first in mixed mode to preserve user gesture for getDisplayMedia)
      if (mode === "tab" || mode === "mixed") {
        this.tabStream = await this.acquireTabStream();
      }
      if (mode === "mic" || mode === "mixed") {
        this.micStream = await this.acquireMicStream();
      }

      // 2. Build Web Audio graph
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === "suspended") {
        await this.audioCtx.resume();
      }

      const mixerGain = this.audioCtx.createGain();
      mixerGain.gain.value = 1.0;

      if (this.micStream) {
        const micSource = this.audioCtx.createMediaStreamSource(this.micStream);
        const micGain = this.audioCtx.createGain();
        micGain.gain.value = 1.0;
        this.micAnalyser = this.audioCtx.createAnalyser();
        this.micAnalyser.fftSize = 512;

        micSource.connect(micGain);
        micGain.connect(this.micAnalyser);
        micGain.connect(mixerGain);
      }

      if (this.tabStream) {
        const tabSource = this.audioCtx.createMediaStreamSource(this.tabStream);
        const tabGain = this.audioCtx.createGain();
        tabGain.gain.value = 1.0;
        this.tabAnalyser = this.audioCtx.createAnalyser();
        this.tabAnalyser.fftSize = 512;

        tabSource.connect(tabGain);
        tabGain.connect(this.tabAnalyser);
        tabGain.connect(mixerGain);
      }

      this.mixedAnalyser = this.audioCtx.createAnalyser();
      this.mixedAnalyser.fftSize = 512;
      mixerGain.connect(this.mixedAnalyser);

      this.muteGainNode = this.audioCtx.createGain();
      this.muteGainNode.gain.value = 0;
      this.vad.reset();

      // Prefer modern AudioWorkletNode with automatic fallback to ScriptProcessorNode
      const attachedWorklet = await this.attachAudioWorklet(mixerGain);
      if (!attachedWorklet) {
        this.attachScriptProcessor(mixerGain);
      }

      // 3. Start VU meter polling (and sample raw mic/tab RMS during active speech)
      const levelBuf = new Float32Array(new ArrayBuffer(512 * 4));
      this.levelTimer = setInterval(() => {
        if (!this.running) return;
        const micRms = readAnalyserRms(this.micAnalyser, levelBuf);
        const tabRms = readAnalyserRms(this.tabAnalyser, levelBuf);
        const mixedRms = readAnalyserRms(this.mixedAnalyser, levelBuf);

        if (this.vad.isCurrentlySpeaking()) {
          this.micRmsAccum += micRms;
          this.tabRmsAccum += tabRms;
          this.rmsSampleCount += 1;
        }

        this.options.onLevel?.({
          mic: Math.min(1, micRms * 4.5),
          tab: Math.min(1, tabRms * 4.5),
          mixed: Math.min(1, mixedRms * 4.5),
        });
      }, 65);

      this.running = true;
      this.options.onStateChange?.("recording");
    } catch (err) {
      await this.cleanup();
      const message =
        err instanceof Error
          ? err.message
          : "Gagal memulai perekaman audio.";
      this.options.onError?.(message);
      this.options.onStateChange?.("idle");
      throw err;
    }
  }

  private async attachAudioWorklet(mixerGain: GainNode): Promise<boolean> {
    if (
      !this.audioCtx ||
      !this.muteGainNode ||
      typeof AudioWorkletNode === "undefined" ||
      !this.audioCtx.audioWorklet ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return false;
    }

    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_PROCESSOR_CODE], {
        type: "application/javascript",
      });
      blobUrl = URL.createObjectURL(blob);
      await this.audioCtx.audioWorklet.addModule(blobUrl);

      const node = new AudioWorkletNode(this.audioCtx, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });

      node.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (!this.running || !this.audioCtx) return;
        if (event.data instanceof Float32Array) {
          this.handleAudioFrame(event.data, this.audioCtx.sampleRate);
        }
      };

      mixerGain.connect(node);
      node.connect(this.muteGainNode);
      this.muteGainNode.connect(this.audioCtx.destination);
      this.workletNode = node;
      return true;
    } catch {
      return false;
    } finally {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    }
  }

  private attachScriptProcessor(mixerGain: GainNode): void {
    if (!this.audioCtx || !this.muteGainNode) return;
    this.processorNode = this.audioCtx.createScriptProcessor(
      PROCESSOR_BUFFER_SIZE,
      1,
      1
    );
    this.processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
      if (!this.running || !this.audioCtx) return;
      const input = event.inputBuffer.getChannelData(0);
      this.handleAudioFrame(input, this.audioCtx.sampleRate);
    };

    mixerGain.connect(this.processorNode);
    this.processorNode.connect(this.muteGainNode);
    this.muteGainNode.connect(this.audioCtx.destination);
  }

  private buildAndResetChunkMeta(sampleCount: number, sampleRate: number): AudioChunkMeta {
    if (this.rmsSampleCount === 0 && this.vad.isCurrentlySpeaking()) {
      this.micRmsAccum += readAnalyserRms(this.micAnalyser, this.chunkRmsBuf);
      this.tabRmsAccum += readAnalyserRms(this.tabAnalyser, this.chunkRmsBuf);
      this.rmsSampleCount = 1;
    }

    const micAvgRms =
      this.rmsSampleCount > 0 ? this.micRmsAccum / this.rmsSampleCount : 0;
    const tabAvgRms =
      this.rmsSampleCount > 0 ? this.tabRmsAccum / this.rmsSampleCount : 0;

    this.micRmsAccum = 0;
    this.tabRmsAccum = 0;
    this.rmsSampleCount = 0;

    return {
      audioChannel: determineAudioChannel(
        this.options.sourceMode,
        micAvgRms,
        tabAvgRms
      ),
      durationMs: Math.round((sampleCount / sampleRate) * 1000),
      micAvgRms,
      tabAvgRms,
    };
  }

  private handleAudioFrame(frame: Float32Array, sampleRate: number): void {
    if (this.options.rawFrameMode && this.options.onRawFrame) {
      const rms = computeRms(frame);
      const micRms = readAnalyserRms(this.micAnalyser, this.chunkRmsBuf);
      const tabRms = readAnalyserRms(this.tabAnalyser, this.chunkRmsBuf);
      const audioChannel = determineAudioChannel(
        this.options.sourceMode,
        micRms,
        tabRms
      );
      this.options.onRawFrame(frame, sampleRate, { rms, audioChannel });
      return;
    }

    const wasSpeaking = this.vad.isCurrentlySpeaking();
    const emitted = this.vad.processFrame(frame, sampleRate);
    if (emitted) {
      const meta = this.buildAndResetChunkMeta(emitted.length, sampleRate);
      const blob = encodeWav16kMono(emitted, sampleRate);
      this.options.onChunk(blob, meta);
    } else if (wasSpeaking && !this.vad.isCurrentlySpeaking()) {
      // Discarded short noise burst
      this.micRmsAccum = 0;
      this.tabRmsAccum = 0;
      this.rmsSampleCount = 0;
    }
  }

  public flush(): void {
    if (!this.audioCtx || this.options.rawFrameMode) return;
    const sampleRate = this.audioCtx.sampleRate;
    const emitted = this.vad.flush(sampleRate);
    if (emitted) {
      const meta = this.buildAndResetChunkMeta(emitted.length, sampleRate);
      const blob = encodeWav16kMono(emitted, sampleRate);
      this.options.onChunk(blob, meta);
    } else {
      this.micRmsAccum = 0;
      this.tabRmsAccum = 0;
      this.rmsSampleCount = 0;
    }
  }

  public async stop(): Promise<void> {
    if (!this.running) {
      await this.cleanup();
      return;
    }
    this.flush();
    this.running = false;
    await this.cleanup();
    this.options.onLevel?.({ mic: 0, tab: 0, mixed: 0 });
    this.options.onStateChange?.("stopped");
  }

  private async acquireMicStream(): Promise<MediaStream> {
    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    if (this.options.micDeviceId && this.options.micDeviceId !== "default") {
      audioConstraints.deviceId = { exact: this.options.micDeviceId };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (this.running) {
            this.options.onError?.(
              "Mikrofon terputus. Silakan periksa koneksi mikrofon Anda."
            );
            void this.stop();
          }
        };
      }
      return stream;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Izin mikrofon ditolak atau perangkat tidak tersedia (${detail}).`
      );
    }
  }

  private async acquireTabStream(): Promise<MediaStream> {
    if (!navigator.mediaDevices.getDisplayMedia) {
      throw new Error(
        "Browser ini tidak mendukung pengambilan audio tab (getDisplayMedia). Gunakan Chrome atau Edge versi terbaru."
      );
    }

    let displayStream: MediaStream;
    try {
      displayStream = await navigator.mediaDevices.getDisplayMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: true,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Pengambilan audio tab meeting dibatalkan atau ditolak (${detail}).`
      );
    }

    const audioTracks = displayStream.getAudioTracks();
    const videoTracks = displayStream.getVideoTracks();

    if (audioTracks.length === 0) {
      for (const videoTrack of videoTracks) {
        videoTrack.stop();
      }
      throw new Error(
        'Audio tab tidak ditemukan. Pastikan Anda mencentang opsi "Bagikan audio tab / Share tab audio" saat memilih tab meeting.'
      );
    }

    // Keep the video track alive while capturing so Chromium does not mute or
    // terminate the tab audio track; it is stopped during cleanup().
    this.tabDisplayStream = displayStream;

    const handleTabEnded = () => {
      if (this.running) {
        this.options.onError?.(
          "Berbagi audio tab dihentikan oleh pengguna."
        );
        void this.stop();
      }
    };

    const audioOnlyStream = new MediaStream(audioTracks);
    for (const track of audioTracks) {
      track.onended = handleTabEnded;
    }
    for (const videoTrack of videoTracks) {
      videoTrack.onended = handleTabEnded;
    }

    return audioOnlyStream;
  }

  private async cleanup(): Promise<void> {
    if (this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.workletNode = null;
    }

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.processorNode = null;
    }

    if (this.muteGainNode) {
      try {
        this.muteGainNode.disconnect();
      } catch {
        // ignore
      }
      this.muteGainNode = null;
    }

    this.micAnalyser = null;
    this.tabAnalyser = null;
    this.mixedAnalyser = null;

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.micStream = null;
    }

    if (this.tabStream) {
      for (const track of this.tabStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.tabStream = null;
    }

    if (this.tabDisplayStream) {
      for (const track of this.tabDisplayStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.tabDisplayStream = null;
    }

    if (this.audioCtx) {
      try {
        if (this.audioCtx.state !== "closed") {
          await this.audioCtx.close();
        }
      } catch {
        // ignore close errors
      }
      this.audioCtx = null;
    }

    this.micRmsAccum = 0;
    this.tabRmsAccum = 0;
    this.rmsSampleCount = 0;
    this.vad.reset();
  }
}
