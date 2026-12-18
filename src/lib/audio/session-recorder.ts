"use client";

export interface SessionRecorderSnapshot {
  status: "idle" | "recording" | "paused" | "stopped" | "error";
  recordingId: string | null;
  mimeType: string;
  durationMs: number;
  localBytes: number;
  uploadedBytes: number;
  pendingChunks: number;
  uploadState: "idle" | "uploading" | "synced" | "error" | "local-only";
  error: string | null;
}

export interface SessionRecorderOptions {
  sessionId: string;
  source?: "companion" | "studio";
  timesliceMs?: number;
  audioBitsPerSecond?: number;
  onStateChange?: (snapshot: SessionRecorderSnapshot) => void;
}

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
] as const;

const MAX_UPLOAD_ATTEMPTS = 5;
const STOP_UPLOAD_TIMEOUT_MS = 15_000;

function resolveExtensionFromMime(mimeType: string): "webm" | "m4a" | "ogg" | "bin" {
  const lower = mimeType.toLowerCase();
  if (lower.includes("webm")) return "webm";
  if (lower.includes("mp4") || lower.includes("aac") || lower.includes("m4a")) {
    return "m4a";
  }
  if (lower.includes("ogg")) return "ogg";
  return "bin";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class SessionRecorder {
  static isSupported(): boolean {
    if (typeof window === "undefined") return false;
    if (typeof MediaRecorder === "undefined") return false;
    const win = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    return (
      typeof AudioContext !== "undefined" ||
      typeof win.webkitAudioContext !== "undefined"
    );
  }

  static pickMimeType(): string {
    if (
      typeof MediaRecorder === "undefined" ||
      typeof MediaRecorder.isTypeSupported !== "function"
    ) {
      return "";
    }
    for (const candidate of MIME_CANDIDATES) {
      try {
        if (MediaRecorder.isTypeSupported(candidate)) {
          return candidate;
        }
      } catch {
        // Ignore browser-specific errors for unsupported MIME queries
      }
    }
    return "";
  }

  private readonly sessionId: string;
  private readonly source: "companion" | "studio";
  private readonly timesliceMs: number;
  private readonly audioBitsPerSecond: number;
  private readonly onStateChange?: (snapshot: SessionRecorderSnapshot) => void;

  private status: SessionRecorderSnapshot["status"] = "idle";
  private recordingId: string | null = null;
  private mimeType = "";
  private localBytes = 0;
  private uploadedBytes = 0;
  private uploadState: SessionRecorderSnapshot["uploadState"] = "idle";
  private error: string | null = null;

  private attachedStreams: MediaStream[] = [];
  private sourceNodes: MediaStreamAudioSourceNode[] = [];
  private audioContext: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;

  private chunks: Blob[] = [];
  private nextUploadIndex = 0;
  private uploadPromise: Promise<void> | null = null;
  private createRecordingPromise: Promise<void> | null = null;

  private accumulatedMs = 0;
  private activeStartedAt: number | null = null;
  private durationTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  constructor(opts: SessionRecorderOptions) {
    this.sessionId = opts.sessionId;
    this.source = opts.source ?? "companion";
    this.timesliceMs = opts.timesliceMs ?? 5000;
    this.audioBitsPerSecond = opts.audioBitsPerSecond ?? 64000;
    this.onStateChange = opts.onStateChange;
  }

  attachStreams(streams: MediaStream[]): void {
    this.attachedStreams = streams.slice();
    this.disconnectSourceNodes();

    if (!this.audioContext || !this.destination) {
      return;
    }

    for (const stream of this.attachedStreams) {
      if (!stream || stream.getAudioTracks().length === 0) continue;
      const sourceNode = this.audioContext.createMediaStreamSource(stream);
      sourceNode.connect(this.destination);
      this.sourceNodes.push(sourceNode);
    }
  }

  detachStreams(): void {
    this.attachedStreams = [];
    this.disconnectSourceNodes();
  }

  async start(): Promise<void> {
    if (this.disposed) {
      throw new Error("SessionRecorder sudah dibersihkan.");
    }
    if (!SessionRecorder.isSupported()) {
      throw new Error("Browser tidak mendukung perekaman audio.");
    }
    if (this.status === "recording" || this.status === "paused") {
      return;
    }

    const win = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = window.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error("AudioContext tidak tersedia.");
    }

    const audioContext = new AudioCtx();
    this.audioContext = audioContext;
    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    const destination = audioContext.createMediaStreamDestination();
    this.destination = destination;
    this.attachStreams(this.attachedStreams);

    const chosenMime = SessionRecorder.pickMimeType();
    const recorderOpts: MediaRecorderOptions = {
      audioBitsPerSecond: this.audioBitsPerSecond,
    };
    if (chosenMime) {
      recorderOpts.mimeType = chosenMime;
    }

    const recorder = new MediaRecorder(destination.stream, recorderOpts);
    this.mediaRecorder = recorder;

    this.chunks = [];
    this.nextUploadIndex = 0;
    this.recordingId = null;
    this.localBytes = 0;
    this.uploadedBytes = 0;
    this.error = null;
    this.accumulatedMs = 0;
    this.activeStartedAt = Date.now();
    this.uploadState = "idle";
    this.mimeType = chosenMime || recorder.mimeType || "";

    recorder.ondataavailable = (event: BlobEvent) => {
      if (this.disposed) return;
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
        this.localBytes += event.data.size;
        if (!this.mimeType && event.data.type) {
          this.mimeType = event.data.type;
        }
        this.emit();
        if (this.recordingId && this.uploadState !== "local-only") {
          void this.pumpUploads();
        }
      }
    };

    recorder.onerror = () => {
      if (this.disposed) return;
      this.error = "Terjadi kesalahan pada perekam audio.";
      this.status = "error";
      this.freezeActiveDuration();
      this.stopDurationTimer();
      this.emit();
    };

    recorder.start(this.timesliceMs);
    this.status = "recording";
    this.startDurationTimer();
    this.emit();

    const apiMimeType = this.mimeType || "audio/webm";
    this.createRecordingPromise = (async () => {
      try {
        const res = await fetch(
          `/api/sessions/${this.sessionId}/recordings`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mimeType: apiMimeType,
              source: this.source,
            }),
          }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { recording?: { id?: string } };
        const id = data.recording?.id;
        if (!id) {
          throw new Error("ID rekaman tidak ditemukan dalam respons.");
        }
        if (this.disposed) return;
        this.recordingId = id;
        this.emit();
        if (this.chunks.length > 0) {
          void this.pumpUploads();
        }
      } catch {
        if (this.disposed) return;
        this.uploadState = "local-only";
        this.emit();
      }
    })();

    await this.createRecordingPromise;
  }

  pause(): void {
    if (this.status !== "recording" || this.disposed) return;
    this.freezeActiveDuration();
    this.stopDurationTimer();
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      try {
        this.mediaRecorder.pause();
      } catch {
        // Ignore if browser rejects pause transition
      }
    }
    this.status = "paused";
    this.emit();
  }

  resume(): void {
    if (this.status !== "paused" || this.disposed) return;
    if (this.mediaRecorder && this.mediaRecorder.state === "paused") {
      try {
        this.mediaRecorder.resume();
      } catch {
        // Ignore if browser rejects resume transition
      }
    }
    this.activeStartedAt = Date.now();
    this.status = "recording";
    this.startDurationTimer();
    this.emit();
  }

  async stop(): Promise<SessionRecorderSnapshot> {
    this.stopDurationTimer();
    this.freezeActiveDuration();

    const recorder = this.mediaRecorder;
    if (
      recorder &&
      (recorder.state === "recording" || recorder.state === "paused")
    ) {
      await new Promise<void>((resolve) => {
        const handleStop = () => {
          recorder.removeEventListener("stop", handleStop);
          resolve();
        };
        recorder.addEventListener("stop", handleStop);
        if (recorder.state === "recording") {
          try {
            recorder.requestData();
          } catch {
            // Ignore requestData errors on stop
          }
        }
        try {
          recorder.stop();
        } catch {
          recorder.removeEventListener("stop", handleStop);
          resolve();
        }
      });
    }

    if (this.createRecordingPromise) {
      await this.createRecordingPromise.catch(() => undefined);
    }

    if (this.recordingId && this.uploadState !== "local-only") {
      if (this.nextUploadIndex < this.chunks.length || this.uploadPromise) {
        await Promise.race([
          this.pumpUploads(),
          sleep(STOP_UPLOAD_TIMEOUT_MS),
        ]);
      }

      try {
        const res = await fetch(
          `/api/sessions/${this.sessionId}/recordings/${this.recordingId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "complete",
              durationMs: this.accumulatedMs,
            }),
          }
        );
        if (!res.ok && !this.error) {
          this.error = "Gagal menandai rekaman selesai di server.";
        }
      } catch {
        if (!this.error) {
          this.error = "Gagal menghubungi server saat menyelesaikan rekaman.";
        }
      }
    }

    await this.cleanupAudioContext();
    this.mediaRecorder = null;
    this.status = "stopped";
    this.emit();

    return this.getSnapshot();
  }

  getLocalBlob(): Blob | null {
    if (this.chunks.length === 0) return null;
    return new Blob(this.chunks, {
      type: this.mimeType || this.chunks[0]?.type || "audio/webm",
    });
  }

  suggestedFilename(): string {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    const ext = resolveExtensionFromMime(this.mimeType);
    return `dadaotalk-${this.sessionId}-${yyyy}${mm}${dd}-${hh}${min}.${ext}`;
  }

  getSnapshot(): SessionRecorderSnapshot {
    const durationMs =
      this.accumulatedMs +
      (this.status === "recording" && this.activeStartedAt !== null
        ? Math.max(0, Date.now() - this.activeStartedAt)
        : 0);

    return {
      status: this.status,
      recordingId: this.recordingId,
      mimeType: this.mimeType,
      durationMs,
      localBytes: this.localBytes,
      uploadedBytes: this.uploadedBytes,
      pendingChunks: Math.max(0, this.chunks.length - this.nextUploadIndex),
      uploadState: this.uploadState,
      error: this.error,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.stopDurationTimer();
    this.freezeActiveDuration();

    if (
      this.mediaRecorder &&
      (this.mediaRecorder.state === "recording" ||
        this.mediaRecorder.state === "paused")
    ) {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore stop errors during dispose
      }
    }
    this.mediaRecorder = null;
    this.detachStreams();
    void this.cleanupAudioContext();
  }

  private disconnectSourceNodes(): void {
    for (const node of this.sourceNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
    }
    this.sourceNodes = [];
  }

  private async cleanupAudioContext(): Promise<void> {
    this.disconnectSourceNodes();
    this.destination = null;
    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      await ctx.close().catch(() => undefined);
    }
  }

  private freezeActiveDuration(): void {
    if (this.activeStartedAt !== null) {
      this.accumulatedMs += Math.max(0, Date.now() - this.activeStartedAt);
      this.activeStartedAt = null;
    }
  }

  private startDurationTimer(): void {
    this.stopDurationTimer();
    this.durationTimer = setInterval(() => {
      if (!this.disposed && this.status === "recording") {
        this.emit();
      }
    }, 1000);
  }

  private stopDurationTimer(): void {
    if (this.durationTimer !== null) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
  }

  private emit(): void {
    if (this.onStateChange) {
      this.onStateChange(this.getSnapshot());
    }
  }

  private sumBytesUpTo(count: number): number {
    let total = 0;
    const limit = Math.min(count, this.chunks.length);
    for (let i = 0; i < limit; i++) {
      total += this.chunks[i].size;
    }
    return total;
  }

  private pumpUploads(): Promise<void> {
    if (this.uploadPromise) {
      return this.uploadPromise;
    }
    this.uploadPromise = this.runUploadLoop().finally(() => {
      this.uploadPromise = null;
    });
    return this.uploadPromise;
  }

  private async runUploadLoop(): Promise<void> {
    if (this.createRecordingPromise) {
      await this.createRecordingPromise.catch(() => undefined);
    }
    if (this.disposed || !this.recordingId || this.uploadState === "local-only") {
      return;
    }

    while (this.nextUploadIndex < this.chunks.length && !this.disposed) {
      const idx = this.nextUploadIndex;
      const blob = this.chunks[idx];
      this.uploadState = "uploading";
      this.emit();

      let advanced = false;

      for (let attempt = 0; attempt < MAX_UPLOAD_ATTEMPTS; attempt++) {
        if (this.disposed) return;

        try {
          const res = await fetch(
            `/api/sessions/${this.sessionId}/recordings/${this.recordingId}/chunks`,
            {
              method: "POST",
              headers: {
                "x-chunk-index": String(idx),
                "Content-Type": this.mimeType || "application/octet-stream",
              },
              body: blob,
            }
          );

          if (res.ok) {
            this.nextUploadIndex = idx + 1;
            this.uploadedBytes = this.sumBytesUpTo(this.nextUploadIndex);
            this.error = null;
            this.emit();
            advanced = true;
            break;
          }

          if (res.status === 409) {
            const data = (await res.json().catch(() => null)) as {
              expectedIndex?: number;
            } | null;
            const expectedIndex = data?.expectedIndex;
            if (
              typeof expectedIndex === "number" &&
              Number.isInteger(expectedIndex) &&
              expectedIndex > this.nextUploadIndex
            ) {
              this.nextUploadIndex = Math.min(expectedIndex, this.chunks.length);
              this.uploadedBytes = this.sumBytesUpTo(this.nextUploadIndex);
              this.error = null;
              this.emit();
              advanced = true;
              break;
            }
            this.uploadState = "error";
            this.error = "Urutan chunk rekaman tidak sinkron dengan server.";
            this.emit();
            return;
          }

          if (res.status === 400 || res.status === 404 || res.status === 413) {
            const data = (await res.json().catch(() => null)) as {
              error?: string;
            } | null;
            this.uploadState = "error";
            this.error =
              data?.error || `Gagal mengunggah rekaman (HTTP ${res.status}).`;
            this.emit();
            return;
          }
        } catch {
          // Network failure; retry with exponential backoff
        }

        if (attempt < MAX_UPLOAD_ATTEMPTS - 1) {
          await sleep(500 * 2 ** attempt);
        }
      }

      if (!advanced) {
        this.uploadState = "error";
        this.error = "Gagal mengunggah potongan rekaman ke server.";
        this.emit();
        return;
      }
    }

    if (!this.disposed && this.nextUploadIndex >= this.chunks.length) {
      this.uploadState = this.chunks.length > 0 ? "synced" : "idle";
      this.emit();
    }
  }
}
