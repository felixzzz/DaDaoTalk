import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { createId } from "@/lib/id";

export interface RecordingManifest {
  id: string;
  sessionId: string;
  source: "companion" | "studio";
  mimeType: string;
  ext: "webm" | "m4a" | "ogg" | "bin";
  filename: string;
  sizeBytes: number;
  chunkCount: number;
  durationMs: number;
  status: "recording" | "complete";
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
}

export const MAX_CHUNK_BYTES = 8 * 1024 * 1024;
export const MAX_RECORDING_BYTES = 1.5 * 1024 * 1024 * 1024;

const ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

const recordingLocks = new Map<string, Promise<unknown>>();

export class RecordingChunkGapError extends Error {
  readonly expectedIndex: number;

  constructor(expectedIndex: number) {
    super(`Indeks chunk rekaman tidak berurutan. Diharapkan ${expectedIndex}.`);
    this.name = "RecordingChunkGapError";
    this.expectedIndex = expectedIndex;
  }
}

export class RecordingTooLargeError extends Error {
  constructor(message = "Ukuran rekaman melebihi batas yang diizinkan.") {
    super(message);
    this.name = "RecordingTooLargeError";
  }
}

export class RecordingAlreadyCompleteError extends Error {
  constructor(message = "Rekaman sudah selesai.") {
    super(message);
    this.name = "RecordingAlreadyCompleteError";
  }
}

export class RecordingNotFoundError extends Error {
  constructor(message = "Rekaman tidak ditemukan.") {
    super(message);
    this.name = "RecordingNotFoundError";
  }
}

export function getRecordingsRootDir(): string {
  const custom = process.env.RECORDINGS_DIR?.trim();
  if (custom) return custom;
  return path.join(process.cwd(), ".data", "recordings");
}

function assertValidId(value: string, label: string): void {
  if (!ID_RE.test(value)) {
    throw new Error(`${label} tidak valid.`);
  }
}

function getSessionDir(sessionId: string): string {
  assertValidId(sessionId, "ID sesi");
  return path.join(getRecordingsRootDir(), sessionId);
}

function getManifestPath(sessionId: string, recId: string): string {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");
  return path.join(getSessionDir(sessionId), `${recId}.json`);
}

function resolveExtension(mimeType: string): RecordingManifest["ext"] {
  const lower = mimeType.toLowerCase();
  if (lower.includes("webm")) return "webm";
  if (lower.includes("mp4") || lower.includes("aac") || lower.includes("m4a")) {
    return "m4a";
  }
  if (lower.includes("ogg")) return "ogg";
  return "bin";
}

async function withRecordingLock<T>(
  sessionId: string,
  recId: string,
  fn: () => Promise<T>
): Promise<T> {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");

  const key = `${sessionId}/${recId}`;
  const prev = recordingLocks.get(key) ?? Promise.resolve();
  const current = prev.catch(() => undefined).then(fn);
  const tail = current.then(
    () => undefined,
    () => undefined
  );
  recordingLocks.set(key, tail);

  try {
    return await current;
  } finally {
    if (recordingLocks.get(key) === tail) {
      recordingLocks.delete(key);
    }
  }
}

async function readManifestUnsafe(
  sessionId: string,
  recId: string
): Promise<RecordingManifest | null> {
  const manifestPath = getManifestPath(sessionId, recId);
  try {
    const raw = await readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw) as RecordingManifest;
    if (
      !parsed ||
      typeof parsed.id !== "string" ||
      typeof parsed.sessionId !== "string" ||
      typeof parsed.filename !== "string"
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function writeManifestUnsafe(manifest: RecordingManifest): Promise<void> {
  const manifestPath = getManifestPath(manifest.sessionId, manifest.id);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
}

export function getRecordingFilePath(manifest: RecordingManifest): string {
  assertValidId(manifest.sessionId, "ID sesi");
  assertValidId(manifest.id, "ID rekaman");
  if (
    !manifest.filename ||
    path.basename(manifest.filename) !== manifest.filename ||
    manifest.filename.includes("..")
  ) {
    throw new Error("Nama file rekaman tidak valid.");
  }
  return path.join(getSessionDir(manifest.sessionId), manifest.filename);
}

export async function createRecording(
  sessionId: string,
  opts: { mimeType: string; source: "companion" | "studio" }
): Promise<RecordingManifest> {
  assertValidId(sessionId, "ID sesi");
  const id = createId("rec");
  assertValidId(id, "ID rekaman");

  const mimeType = opts.mimeType.trim() || "application/octet-stream";
  const ext = resolveExtension(mimeType);
  const filename = `${id}.${ext}`;
  const now = new Date().toISOString();

  const manifest: RecordingManifest = {
    id,
    sessionId,
    source: opts.source,
    mimeType,
    ext,
    filename,
    sizeBytes: 0,
    chunkCount: 0,
    durationMs: 0,
    status: "recording",
    createdAt: now,
    updatedAt: now,
    endedAt: null,
  };

  const sessionDir = getSessionDir(sessionId);
  await mkdir(sessionDir, { recursive: true });
  await writeFile(getRecordingFilePath(manifest), Buffer.alloc(0));
  await writeManifestUnsafe(manifest);

  return manifest;
}

export async function listRecordings(
  sessionId: string
): Promise<RecordingManifest[]> {
  const sessionDir = getSessionDir(sessionId);
  let entries: string[];
  try {
    entries = await readdir(sessionDir);
  } catch {
    return [];
  }

  const manifests: RecordingManifest[] = [];
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    const recId = entry.slice(0, -5);
    if (!ID_RE.test(recId)) continue;
    const manifest = await readManifestUnsafe(sessionId, recId);
    if (manifest && manifest.sessionId === sessionId) {
      manifests.push(manifest);
    }
  }

  manifests.sort((a, b) => {
    const diff = (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });

  return manifests;
}

export async function getRecording(
  sessionId: string,
  recId: string
): Promise<RecordingManifest | null> {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");
  return readManifestUnsafe(sessionId, recId);
}

export async function appendChunk(
  sessionId: string,
  recId: string,
  index: number,
  buf: Buffer
): Promise<{ manifest: RecordingManifest; skipped: boolean }> {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");

  if (!Number.isInteger(index) || index < 0) {
    throw new Error("Indeks chunk rekaman tidak valid.");
  }
  if (buf.byteLength > MAX_CHUNK_BYTES) {
    throw new RecordingTooLargeError(
      `Ukuran chunk (${buf.byteLength} byte) melebihi batas 8 MB.`
    );
  }

  return withRecordingLock(sessionId, recId, async () => {
    const manifest = await readManifestUnsafe(sessionId, recId);
    if (!manifest) {
      throw new RecordingNotFoundError();
    }
    if (manifest.status === "complete") {
      throw new RecordingAlreadyCompleteError();
    }
    if (index < manifest.chunkCount) {
      return { manifest, skipped: true };
    }
    if (index > manifest.chunkCount) {
      throw new RecordingChunkGapError(manifest.chunkCount);
    }

    const nextSize = manifest.sizeBytes + buf.byteLength;
    if (nextSize > MAX_RECORDING_BYTES) {
      throw new RecordingTooLargeError(
        "Total ukuran rekaman melebihi batas maksimum 1,5 GB."
      );
    }

    await appendFile(getRecordingFilePath(manifest), buf);

    const updated: RecordingManifest = {
      ...manifest,
      sizeBytes: nextSize,
      chunkCount: index + 1,
      updatedAt: new Date().toISOString(),
    };
    await writeManifestUnsafe(updated);

    return { manifest: updated, skipped: false };
  });
}

export async function finalizeRecording(
  sessionId: string,
  recId: string,
  opts: { durationMs: number }
): Promise<RecordingManifest | null> {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");

  return withRecordingLock(sessionId, recId, async () => {
    const manifest = await readManifestUnsafe(sessionId, recId);
    if (!manifest) {
      return null;
    }

    const now = new Date().toISOString();
    const durationMs =
      Number.isFinite(opts.durationMs) && opts.durationMs >= 0
        ? Math.round(opts.durationMs)
        : 0;

    const updated: RecordingManifest = {
      ...manifest,
      status: "complete",
      durationMs,
      endedAt: manifest.endedAt ?? now,
      updatedAt: now,
    };
    await writeManifestUnsafe(updated);
    return updated;
  });
}

export async function deleteRecording(
  sessionId: string,
  recId: string
): Promise<boolean> {
  assertValidId(sessionId, "ID sesi");
  assertValidId(recId, "ID rekaman");

  return withRecordingLock(sessionId, recId, async () => {
    const manifest = await readManifestUnsafe(sessionId, recId);
    if (!manifest) {
      return false;
    }

    await Promise.all([
      rm(getRecordingFilePath(manifest), { force: true }),
      rm(getManifestPath(sessionId, recId), { force: true }),
    ]);
    return true;
  });
}

export async function deleteSessionRecordings(
  sessionId: string
): Promise<void> {
  const sessionDir = getSessionDir(sessionId);
  await rm(sessionDir, { recursive: true, force: true });
}
