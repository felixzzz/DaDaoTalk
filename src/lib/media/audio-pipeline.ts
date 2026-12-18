import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getMaxMediaDurationSec, resolveBinary } from "./sources";

const execFileAsync = promisify(execFile);

export interface MediaProbeInfo {
  durationSec: number;
  hasAudio: boolean;
}

export interface AudioChunk {
  index: number;
  filePath: string;
  startSec: number;
  endSec: number;
  sizeBytes: number;
  mimeType: string;
}

export const DEFAULT_CHUNK_SECONDS = 30;

export function formatMediaTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export async function withTempMediaDir<T>(
  fn: (workDir: string) => Promise<T>
): Promise<T> {
  const workDir = await mkdtemp(path.join(os.tmpdir(), "dadaotalk-media-"));
  try {
    return await fn(workDir);
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {
      // ignore cleanup errors
    });
  }
}

export async function probeMediaFile(
  filePath: string,
  signal?: AbortSignal
): Promise<MediaProbeInfo> {
  const ffprobePath = await resolveBinary("ffprobe");
  if (!ffprobePath) {
    throw new Error(
      "ffprobe tidak ditemukan di server. Pastikan FFmpeg terinstal untuk memproses video."
    );
  }

  try {
    const { stdout } = await execFileAsync(
      ffprobePath,
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      {
        timeout: 30_000,
        maxBuffer: 4 * 1024 * 1024,
        signal,
      }
    );

    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; duration?: string }>;
    };

    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const audioStream = streams.find((s) => s.codec_type === "audio");
    const hasAudio = Boolean(audioStream);

    const durationRaw =
      Number(parsed.format?.duration) || Number(audioStream?.duration) || 0;
    const durationSec = Number.isFinite(durationRaw) ? durationRaw : 0;

    return { durationSec, hasAudio };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(msg)) {
      throw new Error("Analisis media dibatalkan.");
    }
    throw new Error(
      "File tidak dapat dibaca sebagai video/audio yang valid. Pastikan file tidak rusak."
    );
  }
}

export async function extractAndChunkAudio(
  inputPath: string,
  workDir: string,
  options?: {
    chunkSeconds?: number;
    signal?: AbortSignal;
  }
): Promise<{ chunks: AudioChunk[]; durationSec: number }> {
  const ffmpegPath = await resolveBinary("ffmpeg");
  if (!ffmpegPath) {
    throw new Error(
      "FFmpeg tidak ditemukan di server. Pastikan FFmpeg terinstal untuk mengekstrak audio dari video."
    );
  }

  const probe = await probeMediaFile(inputPath, options?.signal);
  if (!probe.hasAudio) {
    throw new Error(
      "Video tidak memiliki trek audio untuk ditranskripsi."
    );
  }

  const maxDuration = getMaxMediaDurationSec();
  if (probe.durationSec > maxDuration) {
    throw new Error(
      `Durasi media (${Math.round(probe.durationSec / 60)} menit) melebihi batas maksimal ${Math.round(maxDuration / 60)} menit.`
    );
  }

  const chunkSeconds = Math.max(
    15,
    Math.min(55, options?.chunkSeconds ?? DEFAULT_CHUNK_SECONDS)
  );
  const chunkPattern = path.join(workDir, "chunk_%04d.mp3");

  // Extract 16kHz mono 48kbps MP3 and split into clean chunks
  try {
    await execFileAsync(
      ffmpegPath,
      [
        "-y",
        "-i",
        inputPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "48k",
        "-f",
        "segment",
        "-segment_time",
        String(chunkSeconds),
        "-reset_timestamps",
        "1",
        chunkPattern,
      ],
      {
        timeout: 10 * 60_000,
        maxBuffer: 10 * 1024 * 1024,
        signal: options?.signal,
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/abort/i.test(msg)) {
      throw new Error("Ekstraksi audio dibatalkan.");
    }
    throw new Error(
      `Gagal mengekstrak audio dari video dengan FFmpeg: ${msg.slice(0, 220)}`
    );
  }

  const files = (await readdir(workDir))
    .filter((f) => /^chunk_\d{4}\.mp3$/.test(f))
    .sort();

  if (files.length === 0) {
    throw new Error("Tidak ada segmen audio yang berhasil diekstrak.");
  }

  const chunks: AudioChunk[] = [];
  for (let i = 0; i < files.length; i++) {
    const filePath = path.join(workDir, files[i]);
    const info = await stat(filePath);
    if (info.size < 256) continue;
    const startSec = i * chunkSeconds;
    const endSec =
      probe.durationSec > 0
        ? Math.min(probe.durationSec, (i + 1) * chunkSeconds)
        : (i + 1) * chunkSeconds;
    chunks.push({
      index: i,
      filePath,
      startSec,
      endSec,
      sizeBytes: info.size,
      mimeType: "audio/mpeg",
    });
  }

  if (chunks.length === 0) {
    throw new Error("Audio yang diekstrak kosong.");
  }

  return {
    chunks,
    durationSec: probe.durationSec,
  };
}
