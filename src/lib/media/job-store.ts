import { mkdir, readdir, readFile, rm, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SessionMode, TranslationDirection } from "@/db/schema";
import type { MediaSourceKind } from "./sources";

export type MediaJobStatus =
  | "extracting"
  | "transcribing"
  | "summarizing"
  | "paused"
  | "failed"
  | "done";

export interface MediaJobChunkEntry {
  index: number;
  filename: string;
  startSec: number;
  endSec: number;
  sizeBytes: number;
  mimeType: string;
}

export interface MediaJobManifest {
  jobId: string;
  sessionId: string;
  roomCode: string;
  title: string;
  sourceKind: MediaSourceKind;
  sourceLabel: string;
  mode: SessionMode;
  direction: TranslationDirection;
  contextNotes: string;
  includePinyin: boolean;
  durationSec: number;
  totalChunks: number;
  /** 0-based index of the next chunk to transcribe (all chunks < nextChunkIndex are saved in DB) */
  nextChunkIndex: number;
  lastSeq: number;
  status: MediaJobStatus;
  lastError?: string;
  chunks: MediaJobChunkEntry[];
  createdAt: string;
  updatedAt: string;
}

const JOB_ID_RE = /^[a-zA-Z0-9_-]{6,80}$/;
const STALE_JOB_MAX_AGE_MS = 48 * 60 * 60 * 1000; // 48 hours

export function getMediaJobsRootDir(): string {
  const custom = process.env.MEDIA_JOBS_DIR?.trim();
  if (custom) return custom;
  return path.join(os.tmpdir(), "dadaotalk-media-jobs");
}

export function isValidJobId(jobId: string): boolean {
  return JOB_ID_RE.test(jobId);
}

export function getMediaJobDir(jobId: string): string {
  if (!isValidJobId(jobId)) {
    throw new Error("ID pekerjaan media tidak valid.");
  }
  return path.join(getMediaJobsRootDir(), jobId);
}

export async function createMediaJobDir(jobId: string): Promise<string> {
  const dir = getMediaJobDir(jobId);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function saveMediaJobManifest(
  manifest: MediaJobManifest
): Promise<void> {
  const dir = getMediaJobDir(manifest.jobId);
  await mkdir(dir, { recursive: true });
  const updated: MediaJobManifest = {
    ...manifest,
    updatedAt: new Date().toISOString(),
  };
  const manifestPath = path.join(dir, "job.json");
  await writeFile(manifestPath, JSON.stringify(updated, null, 2), "utf8");
}

export async function loadMediaJobManifest(
  jobId: string
): Promise<MediaJobManifest | null> {
  if (!isValidJobId(jobId)) return null;
  const manifestPath = path.join(getMediaJobDir(jobId), "job.json");
  try {
    const raw = await readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw) as MediaJobManifest;
    if (!parsed || typeof parsed.jobId !== "string" || !Array.isArray(parsed.chunks)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function deleteMediaJob(jobId: string): Promise<boolean> {
  if (!isValidJobId(jobId)) return false;
  const dir = getMediaJobDir(jobId);
  try {
    await rm(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

export async function safeRemoveFile(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch {
    // ignore
  }
}

export async function listResumableMediaJobs(): Promise<MediaJobManifest[]> {
  const root = getMediaJobsRootDir();
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return [];
  }

  const now = Date.now();
  const jobs: MediaJobManifest[] = [];

  for (const entry of entries) {
    if (!isValidJobId(entry)) continue;
    const dir = path.join(root, entry);
    try {
      const manifest = await loadMediaJobManifest(entry);
      if (!manifest) {
        // Prune orphan temp directories older than 2 hours
        const info = await stat(dir).catch(() => null);
        if (info && now - info.mtimeMs > 2 * 60 * 60 * 1000) {
          await rm(dir, { recursive: true, force: true }).catch(() => {});
        }
        continue;
      }

      const updatedMs = Date.parse(manifest.updatedAt) || 0;
      if (
        manifest.status === "done" ||
        (updatedMs > 0 && now - updatedMs > STALE_JOB_MAX_AGE_MS)
      ) {
        await rm(dir, { recursive: true, force: true }).catch(() => {});
        continue;
      }

      jobs.push(manifest);
    } catch {
      // ignore corrupted entry
    }
  }

  jobs.sort(
    (a, b) =>
      (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
  );
  return jobs;
}
