"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileAudio,
  FileText,
  FileVideo,
  Film,
  HardDrive,
  Link2,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
  Youtube,
} from "lucide-react";
import type { SessionMode, TranslationDirection } from "@/db/schema";

type SourceTab = "upload" | "youtube" | "google_drive";
type PipelineStage =
  | "ingesting"
  | "extracting"
  | "transcribing"
  | "summarizing"
  | "done";

interface MediaStatus {
  ffmpegAvailable: boolean;
  ytDlpAvailable: boolean;
  maxUploadMb: number;
  maxDurationMin: number;
}

interface ResumableJob {
  jobId: string;
  sessionId: string;
  roomCode: string;
  title: string;
  sourceKind: "upload" | "youtube" | "google_drive";
  sourceLabel: string;
  mode: SessionMode;
  direction: TranslationDirection;
  durationSec: number;
  totalChunks: number;
  completedChunks: number;
  status: string;
  lastError: string | null;
  updatedAt: string;
}

interface StreamedSegment {
  id: string;
  seq: number;
  timestamp: string;
  detectedLang: string;
  sourceText: string;
  textId: string;
  textZhTw: string;
  pinyin: string;
  speakerId: string;
  speakerLabel: string;
}

interface BilingualMinutes {
  summaryId: string;
  summaryZhTw: string;
  keyPoints: Array<{ id: string; zhTw: string }>;
  decisions: Array<{ id: string; zhTw: string }>;
  actionItems: Array<{
    taskId: string;
    taskZhTw: string;
    pic: string;
    deadline: string;
  }>;
  rawMarkdown: string;
}

interface CompletedResult {
  sessionId: string;
  roomCode: string;
  title: string;
  durationSec: number;
  segmentCount: number;
  minutes: BilingualMinutes;
}

interface MediaMetadata {
  jobId: string;
  title: string;
  sourceKind: string;
  sourceLabel: string;
  durationSec: number;
  totalChunks: number;
  resumedFromChunk?: number;
  sessionId: string;
  roomCode: string;
}

const STAGES: Array<{
  key: PipelineStage;
  label: string;
  labelZh: string;
}> = [
  { key: "ingesting", label: "Sumber Media", labelZh: "讀取媒體" },
  { key: "extracting", label: "Ekstrak Audio", labelZh: "提取音訊" },
  { key: "transcribing", label: "Transkripsi AI", labelZh: "語音轉錄" },
  { key: "summarizing", label: "Ringkasan", labelZh: "生成摘要" },
];

const ACCEPTED_FILE_TYPES =
  "video/*,audio/*,.mp4,.mov,.mkv,.webm,.m4v,.avi,.mp3,.wav,.m4a,.ogg,.flac";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "-";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}j ${m}m ${s}d`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s} detik`;
}

function detectLinkKindClient(
  rawUrl: string
): { kind: "youtube" | "google_drive"; id: string } | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (
      host === "youtu.be" ||
      host === "www.youtu.be" ||
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com"
    ) {
      let vid = "";
      if (host.includes("youtu.be")) {
        vid = u.pathname.split("/").filter(Boolean)[0] ?? "";
      } else if (u.pathname === "/watch") {
        vid = u.searchParams.get("v") ?? "";
      } else {
        const parts = u.pathname.split("/").filter(Boolean);
        if (
          parts.length >= 2 &&
          ["shorts", "live", "embed", "v"].includes(parts[0])
        ) {
          vid = parts[1];
        }
      }
      if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
        return { kind: "youtube", id: vid };
      }
    }

    if (
      host === "drive.google.com" ||
      host === "drive.usercontent.google.com" ||
      host === "docs.google.com"
    ) {
      const match = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const fid = match?.[1] || u.searchParams.get("id") || "";
      if (/^[a-zA-Z0-9_-]{10,120}$/.test(fid)) {
        return { kind: "google_drive", id: fid };
      }
    }
  } catch {
    // ignore invalid URL while typing
  }
  return null;
}

export default function VideoTranscribePage() {
  const [sourceTab, setSourceTab] = useState<SourceTab>("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [mediaUrl, setMediaUrl] = useState("");
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<SessionMode>("meeting");
  const [direction, setDirection] = useState<TranslationDirection>("auto");
  const [contextNotes, setContextNotes] = useState("");
  const [includePinyin, setIncludePinyin] = useState(true);

  const [statusInfo, setStatusInfo] = useState<MediaStatus | null>(null);
  const [resumableJobs, setResumableJobs] = useState<ResumableJob[]>([]);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [stage, setStage] = useState<PipelineStage>("ingesting");
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState("");
  const [chunkProgress, setChunkProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [failedJobId, setFailedJobId] = useState<string | null>(null);

  const [metadata, setMetadata] = useState<MediaMetadata | null>(null);
  const [segments, setSegments] = useState<StreamedSegment[]>([]);
  const [result, setResult] = useState<CompletedResult | null>(null);

  const [resultTab, setResultTab] = useState<"summary" | "transcript">(
    "summary"
  );
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [copiedSummary, setCopiedSummary] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadResumableJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/media/jobs", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.jobs)) {
        setResumableJobs(data.jobs);
      }
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    fetch("/api/media/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setStatusInfo(data);
      })
      .catch(() => {});
    void loadResumableJobs();
  }, [loadResumableJobs]);

  useEffect(() => {
    if (!processing) return;
    const started = Date.now();
    setElapsedSec(0);
    const interval = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, [processing]);

  const detectedLink = useMemo(
    () => detectLinkKindClient(mediaUrl),
    [mediaUrl]
  );

  const handleUrlChange = (value: string) => {
    setMediaUrl(value);
    const detected = detectLinkKindClient(value);
    if (detected && sourceTab !== "upload" && detected.kind !== sourceTab) {
      setSourceTab(detected.kind);
    }
  };

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setError(null);
    if (!title.trim()) {
      const cleanName = file.name
        .replace(/\.[^.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim();
      if (cleanName) setTitle(cleanName.slice(0, 160));
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const dropped = e.dataTransfer.files?.[0];
      if (dropped) {
        setSourceTab("upload");
        handleFilePick(dropped);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [title]
  );

  const handlePause = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setProcessing(false);
    setStatusMessage("Proses dijeda. Progres segmen tersimpan.");
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setProcessing(false);
    setError(null);
    setFailedJobId(null);
    setMetadata(null);
    setSegments([]);
    setResult(null);
    setProgress(0);
    setChunkProgress(null);
    setStatusMessage("");
    setSelectedFile(null);
    setMediaUrl("");
    setTitle("");
    setContextNotes("");
    void loadResumableJobs();
  };

  const handleDeleteJob = async (jobId: string) => {
    setDeletingJobId(jobId);
    try {
      await fetch(`/api/media/jobs/${encodeURIComponent(jobId)}`, {
        method: "DELETE",
      });
      setResumableJobs((prev) => prev.filter((j) => j.jobId !== jobId));
      if (failedJobId === jobId) {
        setFailedJobId(null);
      }
    } finally {
      setDeletingJobId(null);
    }
  };

  const consumeMediaStream = async (
    response: Response,
    fallbackJobId?: string
  ) => {
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(
        errData?.error || `Permintaan gagal (HTTP ${response.status}).`
      );
    }

    if (!response.body) {
      throw new Error("Server tidak mengembalikan aliran progres.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let activeJobId = fallbackJobId ?? null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr) continue;

        try {
          const event = JSON.parse(jsonStr);
          if (event.type === "progress") {
            setStage(event.stage);
            setProgress(event.progress);
            setStatusMessage(event.message);
            if (event.jobId) activeJobId = event.jobId;
            if (
              typeof event.chunkIndex === "number" &&
              typeof event.totalChunks === "number"
            ) {
              setChunkProgress({
                current: event.chunkIndex,
                total: event.totalChunks,
              });
            }
          } else if (event.type === "metadata") {
            if (event.jobId) activeJobId = event.jobId;
            setMetadata(event);
          } else if (event.type === "segment" && event.segment) {
            setSegments((prev) => {
              if (prev.some((s) => s.id === event.segment.id)) return prev;
              return [...prev, event.segment];
            });
          } else if (event.type === "done") {
            setResult({
              sessionId: event.sessionId,
              roomCode: event.roomCode,
              title: event.title,
              durationSec: event.durationSec,
              segmentCount: event.segmentCount,
              minutes: event.minutes,
            });
            setStage("done");
            setProgress(100);
            setFailedJobId(null);
            setResultTab("summary");
          } else if (event.type === "error") {
            if (event.jobId) setFailedJobId(event.jobId);
            else if (activeJobId) setFailedJobId(activeJobId);
            throw new Error(event.error || "Gagal memproses video.");
          }
        } catch (parseErr) {
          if (
            parseErr instanceof Error &&
            !(parseErr instanceof SyntaxError)
          ) {
            throw parseErr;
          }
        }
      }
    }
  };

  const handleResumeJob = async (jobId: string) => {
    setError(null);
    setFailedJobId(null);
    setProcessing(true);
    setStage("transcribing");
    setProgress(28);
    setStatusMessage("Memuat progres tersimpan dan melanjutkan transkripsi...");
    setMetadata(null);
    setSegments([]);
    setResult(null);
    setChunkProgress(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch("/api/media/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeJobId: jobId }),
        signal: controller.signal,
      });
      await consumeMediaStream(response, jobId);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setFailedJobId(jobId);
        setError(
          "Proses dijeda. Progres segmen sudah tersimpan dan dapat dilanjutkan kapan saja tanpa mengulang dari awal."
        );
      } else {
        setFailedJobId(jobId);
        setError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat melanjutkan transkripsi."
        );
      }
    } finally {
      setProcessing(false);
      abortControllerRef.current = null;
      void loadResumableJobs();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFailedJobId(null);

    if (sourceTab === "upload" && !selectedFile) {
      setError("Silakan pilih atau seret file video/audio terlebih dahulu.");
      return;
    }

    if (sourceTab !== "upload") {
      if (!mediaUrl.trim()) {
        setError(
          sourceTab === "youtube"
            ? "Masukkan link video YouTube terlebih dahulu."
            : "Masukkan link file video Google Drive terlebih dahulu."
        );
        return;
      }
      if (!detectedLink) {
        setError(
          "Format link tidak dikenali. Pastikan menggunakan link YouTube (youtube.com / youtu.be) atau Google Drive (drive.google.com/file/d/...)."
        );
        return;
      }
    }

    setProcessing(true);
    setStage("ingesting");
    setProgress(3);
    setStatusMessage(
      sourceTab === "upload"
        ? "Mengunggah file ke server..."
        : "Menghubungi server untuk mengunduh media..."
    );
    setMetadata(null);
    setSegments([]);
    setResult(null);
    setChunkProgress(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let response: Response;

      if (sourceTab === "upload" && selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        if (title.trim()) formData.append("title", title.trim());
        formData.append("mode", mode);
        formData.append("direction", direction);
        if (contextNotes.trim()) {
          formData.append("contextNotes", contextNotes.trim());
        }
        formData.append("includePinyin", String(includePinyin));

        response = await fetch("/api/media/process", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
      } else {
        response = await fetch("/api/media/process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: mediaUrl.trim(),
            title: title.trim() || undefined,
            mode,
            direction,
            contextNotes: contextNotes.trim(),
            includePinyin,
          }),
          signal: controller.signal,
        });
      }

      await consumeMediaStream(response);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        if (metadata?.jobId) setFailedJobId(metadata.jobId);
        setError(
          metadata?.jobId
            ? "Proses dijeda. File audio sudah tersimpan — Anda bisa langsung melanjutkan dari segmen terakhir."
            : "Proses dibatalkan."
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memproses media."
        );
      }
    } finally {
      setProcessing(false);
      abortControllerRef.current = null;
      void loadResumableJobs();
    }
  };

  const handleCopySummary = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.minutes.rawMarkdown);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const filteredSegments = useMemo(() => {
    const q = transcriptSearch.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (seg) =>
        seg.textId.toLowerCase().includes(q) ||
        seg.textZhTw.toLowerCase().includes(q) ||
        seg.pinyin.toLowerCase().includes(q) ||
        seg.speakerLabel.toLowerCase().includes(q)
    );
  }, [segments, transcriptSearch]);

  const currentStageIndex = STAGES.findIndex((s) => s.key === stage);
  const activeResumableJob = failedJobId
    ? resumableJobs.find((j) => j.jobId === failedJobId) ?? null
    : null;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Page Header */}
      <header className="mb-8 flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
            <Film className="h-3.5 w-3.5 text-[#c96a22] dark:text-[#e08238]" />
            <span>Video & Link Transcribe</span>
            <span className="font-zh text-zinc-400">· 影片與連結轉錄摘要</span>
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-[28px]">
            Transkrip & Ringkas Video
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400">
            Unggah file video atau tempel tautan{" "}
            <strong className="font-medium text-zinc-800 dark:text-zinc-200">
              YouTube
            </strong>{" "}
            maupun{" "}
            <strong className="font-medium text-zinc-800 dark:text-zinc-200">
              Google Drive
            </strong>
            . Progres tiap segmen otomatis tersimpan sehingga bisa dilanjutkan
            jika terputus tanpa mengulang dari awal.
          </p>
        </div>

        {result && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-zinc-800 transition-colors hover:bg-[var(--bg-subtle)] dark:text-zinc-100 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Proses Video Lain
          </button>
        )}
      </header>

      {/* Capability warning if FFmpeg is missing */}
      {statusInfo && !statusInfo.ffmpegAvailable && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-zinc-900 dark:text-zinc-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#c96a22]" />
          <div>
            <p className="font-semibold">FFmpeg belum terdeteksi di server</p>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Instal FFmpeg agar server dapat mengekstrak dan memecah audio dari
              file video.
            </p>
          </div>
        </div>
      )}

      {/* Resumable Jobs Panel (visible when there are paused/failed jobs and not currently processing) */}
      {!processing && !result && resumableJobs.length > 0 && (
        <section
          aria-label="Pekerjaan tertunda"
          className="mb-6 rounded-2xl border border-[#c96a22]/35 bg-[#c96a22]/5 p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Pekerjaan Tertunda — Lanjutkan Tanpa Ulang
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Audio sudah diunduh & dipecah. Klik Lanjutkan untuk meneruskan
                dari segmen terakhir yang belum selesai (hemat token).
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {resumableJobs.map((job) => {
              const pct =
                job.totalChunks > 0
                  ? Math.round((job.completedChunks / job.totalChunks) * 100)
                  : 0;
              const isAllTranscribed = job.completedChunks >= job.totalChunks;

              return (
                <div
                  key={job.jobId}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {job.title}
                      </span>
                      <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-medium uppercase text-zinc-500">
                        {job.sourceKind === "youtube"
                          ? "YouTube"
                          : job.sourceKind === "google_drive"
                            ? "Google Drive"
                            : "Upload"}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-medium text-[#c96a22] dark:text-[#e08238]">
                        {job.completedChunks}/{job.totalChunks} segmen ({pct}%)
                      </span>
                      <span>·</span>
                      <span>Durasi: {formatDuration(job.durationSec)}</span>
                      <span>·</span>
                      <span className="font-mono">{job.roomCode}</span>
                    </div>

                    <div className="mt-2 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[#c96a22] dark:bg-[#e08238]"
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>

                    {job.lastError && (
                      <p className="mt-1.5 line-clamp-1 text-[11px] text-rose-600 dark:text-rose-400">
                        Terakhir berhenti: {job.lastError}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResumeJob(job.jobId)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#c96a22] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#e08238] dark:hover:text-white cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {isAllTranscribed
                        ? "Lanjutkan ke Ringkasan"
                        : `Lanjutkan (Segmen ${job.completedChunks + 1})`}
                    </button>

                    <Link
                      href={`/session/${job.sessionId}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-[var(--bg-subtle)] dark:text-zinc-300"
                    >
                      Sesi
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>

                    <button
                      type="button"
                      disabled={deletingJobId === job.jobId}
                      onClick={() => void handleDeleteJob(job.jobId)}
                      title="Hapus cache audio pekerjaan ini"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-zinc-400 hover:border-rose-500/40 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                    >
                      {deletingJobId === job.jobId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Input Form Section */}
      {!result && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          {/* Source Selector Tabs */}
          <div className="mb-6 grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5">
            <button
              type="button"
              disabled={processing}
              onClick={() => {
                setSourceTab("upload");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 sm:text-sm ${
                sourceTab === "upload"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span>Upload File</span>
            </button>

            <button
              type="button"
              disabled={processing}
              onClick={() => {
                setSourceTab("youtube");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 sm:text-sm ${
                sourceTab === "youtube"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <Youtube className="h-4 w-4 shrink-0" />
              <span>YouTube</span>
            </button>

            <button
              type="button"
              disabled={processing}
              onClick={() => {
                setSourceTab("google_drive");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 sm:text-sm ${
                sourceTab === "google_drive"
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <HardDrive className="h-4 w-4 shrink-0" />
              <span>Google Drive</span>
            </button>
          </div>

          {/* Source Input Area */}
          {sourceTab === "upload" ? (
            <div className="mb-6">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_FILE_TYPES}
                disabled={processing}
                className="hidden"
                onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!processing) setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => {
                  if (!processing) fileInputRef.current?.click();
                }}
                className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors cursor-pointer ${
                  dragActive
                    ? "border-[#c96a22] bg-[#c96a22]/5"
                    : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[#c96a22]/60"
                } ${processing ? "pointer-events-none opacity-60" : ""}`}
              >
                {selectedFile ? (
                  <div className="flex w-full max-w-md flex-col items-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#c96a22]/15 text-[#c96a22] dark:text-[#e08238]">
                      {selectedFile.type.startsWith("audio/") ? (
                        <FileAudio className="h-6 w-6" />
                      ) : (
                        <FileVideo className="h-6 w-6" />
                      )}
                    </span>
                    <p className="mt-3 max-w-full truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {selectedFile.name}
                    </p>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {formatBytes(selectedFile.size)} ·{" "}
                      {selectedFile.type || "Media file"}
                    </p>
                    {!processing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedFile(null);
                          if (fileInputRef.current) {
                            fileInputRef.current.value = "";
                          }
                        }}
                        className="mt-3 inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-zinc-600 hover:text-rose-600 dark:text-zinc-400 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Ganti file
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-zinc-600 transition-colors group-hover:border-[#c96a22]/40 group-hover:text-[#c96a22] dark:text-zinc-400">
                      <Upload className="h-5 w-5" />
                    </span>
                    <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Seret & lepas file video di sini, atau klik untuk memilih
                    </p>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Mendukung MP4, MOV, MKV, WebM, AVI, MP3, WAV, M4A · Maks.{" "}
                      {statusInfo?.maxUploadMb ?? 500} MB (hingga{" "}
                      {statusInfo?.maxDurationMin ?? 180} menit)
                    </p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="mb-6 space-y-3">
              <label
                htmlFor="media-url-input"
                className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
              >
                {sourceTab === "youtube"
                  ? "Tautan Video YouTube"
                  : "Tautan File Video Google Drive"}
              </label>
              <div className="relative">
                <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  id="media-url-input"
                  type="url"
                  disabled={processing}
                  value={mediaUrl}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  placeholder={
                    sourceTab === "youtube"
                      ? "https://www.youtube.com/watch?v=... atau https://youtu.be/..."
                      : "https://drive.google.com/file/d/.../view?usp=sharing"
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-3 pr-10 pl-10 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/20 dark:text-zinc-100"
                />
                {mediaUrl && !processing && (
                  <button
                    type="button"
                    onClick={() => setMediaUrl("")}
                    aria-label="Hapus URL"
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {detectedLink ? (
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Terdeteksi{" "}
                    <strong>
                      {detectedLink.kind === "youtube"
                        ? "YouTube Video"
                        : "Google Drive File"}
                    </strong>{" "}
                    (ID: <code className="font-mono">{detectedLink.id}</code>)
                  </span>
                </div>
              ) : sourceTab === "google_drive" ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Tips: Pastikan izin berbagi file di Google Drive diatur ke{" "}
                  <strong className="font-medium text-zinc-700 dark:text-zinc-300">
                    &ldquo;Siapa saja yang memiliki link (Anyone with the
                    link)&rdquo;
                  </strong>
                  .
                </p>
              ) : (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Mendukung YouTube reguler, Shorts, dan rekaman YouTube Live
                  yang sudah selesai.
                </p>
              )}

              {sourceTab === "youtube" &&
                statusInfo &&
                !statusInfo.ytDlpAvailable && (
                  <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      <code>yt-dlp</code> belum terinstal di server. Link
                      YouTube membutuhkan <code>yt-dlp</code>.
                    </span>
                  </div>
                )}
            </div>
          )}

          {/* Options Grid */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="video-title"
                className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Judul Sesi{" "}
                <span className="text-zinc-400">(opsional, otomatis)</span>
              </label>
              <input
                id="video-title"
                type="text"
                disabled={processing}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Kosongkan untuk otomatis dari judul video/file"
                maxLength={200}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/20 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="video-direction"
                className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Arah Bahasa & Terjemahan
              </label>
              <select
                id="video-direction"
                disabled={processing}
                value={direction}
                onChange={(e) =>
                  setDirection(e.target.value as TranslationDirection)
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/20 dark:text-zinc-100"
              >
                <option value="auto">Otomatis (ID ↔ 繁體中文)</option>
                <option value="id-to-zh">Indonesia → 繁體中文</option>
                <option value="zh-to-id">繁體中文 → Indonesia</option>
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Mode Ringkasan
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setMode("meeting")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === "meeting"
                      ? "border-[#c96a22] bg-[#c96a22]/10 text-[#c96a22] dark:text-[#e08238]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  <Video className="h-3.5 w-3.5" />
                  Rapat / Meeting
                </button>
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => setMode("mimbar")}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    mode === "mimbar"
                      ? "border-[#c96a22] bg-[#c96a22]/10 text-[#c96a22] dark:text-[#e08238]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  <Mic className="h-3.5 w-3.5" />
                  Mimbar / Ceramah
                </button>
              </div>
            </div>

            <div className="flex items-end">
              <label className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <span>Sertakan Pinyin (拼音) pada transkrip</span>
                <input
                  type="checkbox"
                  disabled={processing}
                  checked={includePinyin}
                  onChange={(e) => setIncludePinyin(e.target.checked)}
                  className="h-4 w-4 accent-[#c96a22] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="mt-4">
            <label
              htmlFor="video-context"
              className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Catatan Konteks{" "}
              <span className="text-zinc-400">
                (opsional — topik, nama pembicara, atau istilah khusus)
              </span>
            </label>
            <textarea
              id="video-context"
              rows={2}
              disabled={processing}
              value={contextNotes}
              onChange={(e) => setContextNotes(e.target.value)}
              placeholder="Contoh: Ceramah tentang kitab Da Xue, pembicara Pandita Lin..."
              maxLength={4000}
              className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none focus:ring-2 focus:ring-[#c96a22]/20 dark:text-zinc-100"
            />
          </div>

          {/* Error Banner with One-Click Resume when a checkpoint exists */}
          {error && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p className="leading-relaxed">{error}</p>
              </div>
              {failedJobId && !processing && (
                <button
                  type="button"
                  onClick={() => void handleResumeJob(failedJobId)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#c96a22] dark:bg-zinc-100 dark:text-zinc-950 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  {activeResumableJob
                    ? activeResumableJob.completedChunks >=
                      activeResumableJob.totalChunks
                      ? "Lanjutkan ke Ringkasan"
                      : `Lanjutkan dari Segmen ${activeResumableJob.completedChunks + 1}`
                    : "Lanjutkan dari Segmen Terakhir"}
                </button>
              )}
            </div>
          )}

          {/* Submit / Pause Footer */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Hasil otomatis tersimpan sebagai sesi di Dashboard & dapat
              dilanjutkan jika terputus.
            </p>
            <div className="flex items-center gap-2">
              {processing ? (
                <button
                  type="button"
                  onClick={handlePause}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300 cursor-pointer"
                >
                  <Pause className="h-4 w-4" />
                  Jeda (Simpan Progres)
                </button>
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#c96a22] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#e08238] dark:hover:text-white cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Mulai Transkripsi & Ringkasan
                </button>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Live Processing Progress Panel */}
      {processing && (
        <section
          aria-live="polite"
          className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Loader2 className="h-5 w-5 animate-spin text-[#c96a22] dark:text-[#e08238]" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {metadata?.title || "Memproses Media..."}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {statusMessage}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
              {chunkProgress && (
                <span className="rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 font-medium text-zinc-700 dark:text-zinc-300">
                  Segmen {chunkProgress.current}/{chunkProgress.total}
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="h-3.5 w-3.5" />
                {formatDuration(elapsedSec)}
              </span>
              <span className="font-semibold text-[#c96a22] dark:text-[#e08238]">
                {progress}%
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full bg-[#c96a22] transition-all duration-300 dark:bg-[#e08238]"
              style={{ width: `${Math.max(4, progress)}%` }}
            />
          </div>

          {/* 4-Stage Stepper */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STAGES.map((item, idx) => {
              const isDone =
                stage === "done" ||
                (currentStageIndex > -1 && idx < currentStageIndex);
              const isActive = item.key === stage;
              return (
                <div
                  key={item.key}
                  className={`rounded-xl border px-3 py-2 text-xs transition-colors ${
                    isActive
                      ? "border-[#c96a22]/50 bg-[#c96a22]/10 text-zinc-900 dark:text-zinc-100"
                      : isDone
                        ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-zinc-400"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{item.label}</span>
                    {isDone ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : isActive ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#c96a22]" />
                    ) : null}
                  </div>
                  <p className="font-zh mt-0.5 text-[10px] opacity-70">
                    {item.labelZh}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Live Streaming Transcript Preview */}
          {segments.length > 0 && (
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Pratinjau Transkrip Langsung ({segments.length} segmen)
              </p>
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {segments.slice(-15).map((seg) => (
                  <div
                    key={seg.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                        {seg.speakerLabel || "Pembicara 1"}
                      </span>
                      <span className="font-mono">{seg.timestamp}</span>
                    </div>
                    <p className="text-zinc-800 dark:text-zinc-200">
                      {seg.textId}
                    </p>
                    <p className="font-zh mt-1 text-zinc-600 dark:text-zinc-400">
                      {seg.textZhTw}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Completed Result View */}
      {result && (
        <section className="space-y-6">
          <div className="rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Transkripsi & Ringkasan Selesai
                </div>
                <h2 className="mt-2 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                  {result.title}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  <span>Durasi: {formatDuration(result.durationSec)}</span>
                  <span>·</span>
                  <span>{result.segmentCount} segmen transkrip</span>
                  <span>·</span>
                  <span className="font-mono">Kode: {result.roomCode}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-[var(--bg-subtle)] dark:text-zinc-200 cursor-pointer"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Markdown
                    </>
                  )}
                </button>

                <a
                  href={`/api/sessions/${result.sessionId}/export/docx`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-[var(--bg-subtle)] dark:text-zinc-200 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh DOCX
                </a>

                <Link
                  href={`/session/${result.sessionId}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#c96a22] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#e08238] dark:hover:text-white cursor-pointer"
                >
                  <span>Buka di Studio</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>

          {/* Result Tabs */}
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setResultTab("summary")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                resultTab === "summary"
                  ? "border-[#c96a22] text-zinc-900 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ringkasan & Notulensi
            </button>
            <button
              type="button"
              onClick={() => setResultTab("transcript")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                resultTab === "transcript"
                  ? "border-[#c96a22] text-zinc-900 dark:text-zinc-50"
                  : "border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Transkrip Lengkap ({segments.length})
            </button>
          </div>

          {resultTab === "summary" ? (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c96a22] dark:text-[#e08238]">
                    Ringkasan (Bahasa Indonesia)
                  </p>
                  <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                    {result.minutes.summaryId || "-"}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                  <p className="font-zh text-[11px] font-semibold uppercase tracking-wider text-[#c96a22] dark:text-[#e08238]">
                    重點摘要（繁體中文）
                  </p>
                  <p className="font-zh mt-2.5 whitespace-pre-line text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                    {result.minutes.summaryZhTw || "-"}
                  </p>
                </div>
              </div>

              {result.minutes.keyPoints.length > 0 && (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Poin Utama{" "}
                    <span className="font-zh text-xs font-normal text-zinc-400">
                      · 主要重點
                    </span>
                  </h3>
                  <ul className="mt-3 space-y-3">
                    {result.minutes.keyPoints.map((kp, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm"
                      >
                        <p className="text-zinc-800 dark:text-zinc-200">
                          {idx + 1}. {kp.id}
                        </p>
                        {kp.zhTw && (
                          <p className="font-zh mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {kp.zhTw}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.minutes.decisions.length > 0 && (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Keputusan / Kesimpulan{" "}
                    <span className="font-zh text-xs font-normal text-zinc-400">
                      · 決議與結論
                    </span>
                  </h3>
                  <ul className="mt-3 space-y-2.5">
                    {result.minutes.decisions.map((dec, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm"
                      >
                        <p className="text-zinc-800 dark:text-zinc-200">
                          • {dec.id}
                        </p>
                        {dec.zhTw && (
                          <p className="font-zh mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {dec.zhTw}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.minutes.actionItems.length > 0 && (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Tindak Lanjut{" "}
                    <span className="font-zh text-xs font-normal text-zinc-400">
                      · 待辦事項
                    </span>
                  </h3>
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-zinc-500">
                          <th className="py-2 pr-3 font-medium">
                            Tugas (ID / 繁中)
                          </th>
                          <th className="py-2 px-3 font-medium">PIC</th>
                          <th className="py-2 pl-3 font-medium">Tenggat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {result.minutes.actionItems.map((act, idx) => (
                          <tr key={idx}>
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-zinc-800 dark:text-zinc-200">
                                {act.taskId}
                              </p>
                              {act.taskZhTw && (
                                <p className="font-zh mt-0.5 text-zinc-500">
                                  {act.taskZhTw}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">
                              {act.pic || "-"}
                            </td>
                            <td className="py-2.5 pl-3 text-zinc-600 dark:text-zinc-400">
                              {act.deadline || "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={transcriptSearch}
                  onChange={(e) => setTranscriptSearch(e.target.value)}
                  placeholder="Cari kata dalam transkrip (Indonesia, 繁體中文, atau pembicara)..."
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 pr-4 pl-10 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#c96a22] focus:outline-none dark:text-zinc-100"
                />
              </div>

              <div className="space-y-3">
                {filteredSegments.map((seg) => (
                  <div
                    key={seg.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                  >
                    <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {seg.speakerLabel || "Pembicara 1"}
                      </span>
                      <span className="font-mono text-[11px]">
                        #{seg.seq} · {seg.timestamp}
                      </span>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <p className="text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                        {seg.textId}
                      </p>
                      <div>
                        <p className="font-zh text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
                          {seg.textZhTw}
                        </p>
                        {seg.pinyin && (
                          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {seg.pinyin}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {filteredSegments.length === 0 && (
                  <p className="py-8 text-center text-sm text-zinc-500">
                    Tidak ada segmen yang cocok dengan pencarian Anda.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
