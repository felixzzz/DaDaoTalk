import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendChunk,
  createRecording,
  deleteRecording,
  deleteSessionRecordings,
  finalizeRecording,
  getRecording,
  getRecordingFilePath,
  getRecordingsRootDir,
  listRecordings,
  MAX_CHUNK_BYTES,
  RecordingAlreadyCompleteError,
  RecordingChunkGapError,
  RecordingTooLargeError,
} from "@/lib/recordings/store";

describe("recordings store", () => {
  let tmpDir: string;
  const originalEnv = process.env.RECORDINGS_DIR;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "dadaotalk-rec-test-"));
    process.env.RECORDINGS_DIR = tmpDir;
  });

  afterEach(async () => {
    if (originalEnv === undefined) {
      delete process.env.RECORDINGS_DIR;
    } else {
      process.env.RECORDINGS_DIR = originalEnv;
    }
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("reads RECORDINGS_DIR dynamically", () => {
    expect(getRecordingsRootDir()).toBe(tmpDir);
  });

  it("creates a recording with correct mime-to-extension mapping and empty audio file", async () => {
    const recWebm = await createRecording("ses_test123", {
      mimeType: "audio/webm;codecs=opus",
      source: "companion",
    });
    expect(recWebm.id.startsWith("rec_")).toBe(true);
    expect(recWebm.ext).toBe("webm");
    expect(recWebm.status).toBe("recording");
    expect(recWebm.sizeBytes).toBe(0);
    expect(recWebm.chunkCount).toBe(0);
    expect(recWebm.endedAt).toBeNull();

    const fileInfo = await stat(getRecordingFilePath(recWebm));
    expect(fileInfo.size).toBe(0);

    const recMp4 = await createRecording("ses_test123", {
      mimeType: "audio/mp4",
      source: "studio",
    });
    expect(recMp4.ext).toBe("m4a");

    const recOgg = await createRecording("ses_test123", {
      mimeType: "audio/ogg",
      source: "companion",
    });
    expect(recOgg.ext).toBe("ogg");

    const recBin = await createRecording("ses_test123", {
      mimeType: "application/octet-stream",
      source: "companion",
    });
    expect(recBin.ext).toBe("bin");
  });

  it("appends chunks sequentially, skips duplicate indices, and rejects gaps", async () => {
    const rec = await createRecording("ses_chunks1", {
      mimeType: "audio/webm",
      source: "companion",
    });

    const c0 = Buffer.from("hello-");
    const c1 = Buffer.from("world!");

    const res0 = await appendChunk("ses_chunks1", rec.id, 0, c0);
    expect(res0.skipped).toBe(false);
    expect(res0.manifest.chunkCount).toBe(1);
    expect(res0.manifest.sizeBytes).toBe(c0.byteLength);

    // Duplicate index 0 should be skipped idempotently
    const dup0 = await appendChunk("ses_chunks1", rec.id, 0, c0);
    expect(dup0.skipped).toBe(true);
    expect(dup0.manifest.chunkCount).toBe(1);
    expect(dup0.manifest.sizeBytes).toBe(c0.byteLength);

    // Gap (index 2 when expected 1) should throw RecordingChunkGapError
    await expect(
      appendChunk("ses_chunks1", rec.id, 2, c1)
    ).rejects.toSatisfy((err: unknown) => {
      return err instanceof RecordingChunkGapError && err.expectedIndex === 1;
    });

    // Index 1 succeeds
    const res1 = await appendChunk("ses_chunks1", rec.id, 1, c1);
    expect(res1.skipped).toBe(false);
    expect(res1.manifest.chunkCount).toBe(2);
    expect(res1.manifest.sizeBytes).toBe(c0.byteLength + c1.byteLength);

    const diskBytes = await readFile(getRecordingFilePath(res1.manifest));
    expect(diskBytes.toString("utf8")).toBe("hello-world!");
  });

  it("rejects chunks exceeding 8 MB", async () => {
    const rec = await createRecording("ses_limit01", {
      mimeType: "audio/webm",
      source: "studio",
    });

    const oversized = Buffer.alloc(MAX_CHUNK_BYTES + 1);
    await expect(
      appendChunk("ses_limit01", rec.id, 0, oversized)
    ).rejects.toBeInstanceOf(RecordingTooLargeError);
  });

  it("finalizes a recording and rejects further chunk appends", async () => {
    const rec = await createRecording("ses_final01", {
      mimeType: "audio/webm",
      source: "studio",
    });
    await appendChunk("ses_final01", rec.id, 0, Buffer.from("abc"));

    const finalized = await finalizeRecording("ses_final01", rec.id, {
      durationMs: 12345,
    });
    expect(finalized).not.toBeNull();
    expect(finalized?.status).toBe("complete");
    expect(finalized?.durationMs).toBe(12345);
    expect(finalized?.endedAt).not.toBeNull();

    await expect(
      appendChunk("ses_final01", rec.id, 1, Buffer.from("def"))
    ).rejects.toBeInstanceOf(RecordingAlreadyCompleteError);

    expect(
      await finalizeRecording("ses_final01", "rec_missing1234", { durationMs: 0 })
    ).toBeNull();
  });

  it("lists recordings sorted newest-first and handles missing directories", async () => {
    expect(await listRecordings("ses_empty_dir")).toEqual([]);

    const older = await createRecording("ses_order01", {
      mimeType: "audio/webm",
      source: "companion",
    });
    await new Promise((r) => setTimeout(r, 15));
    const newer = await createRecording("ses_order01", {
      mimeType: "audio/mp4",
      source: "studio",
    });

    const listed = await listRecordings("ses_order01");
    expect(listed.map((r) => r.id)).toEqual([newer.id, older.id]);
  });

  it("deletes individual recordings and entire session recording folders", async () => {
    const rec1 = await createRecording("ses_delete1", {
      mimeType: "audio/webm",
      source: "companion",
    });
    const rec2 = await createRecording("ses_delete1", {
      mimeType: "audio/webm",
      source: "studio",
    });

    expect(await deleteRecording("ses_delete1", rec1.id)).toBe(true);
    expect(await deleteRecording("ses_delete1", rec1.id)).toBe(false);
    expect(await getRecording("ses_delete1", rec1.id)).toBeNull();
    expect(await getRecording("ses_delete1", rec2.id)).not.toBeNull();

    await deleteSessionRecordings("ses_delete1");
    expect(await listRecordings("ses_delete1")).toEqual([]);
  });

  it("rejects invalid IDs and path traversal attempts", async () => {
    await expect(
      createRecording("../x", { mimeType: "audio/webm", source: "companion" })
    ).rejects.toThrow();
    await expect(listRecordings("../x")).rejects.toThrow();
    await expect(getRecording("ses_valid01", "../etc/passwd")).rejects.toThrow();
    await expect(
      appendChunk("ses_valid01", "../../evil", 0, Buffer.from("x"))
    ).rejects.toThrow();
    await expect(deleteRecording("abc", "rec_123456")).rejects.toThrow();
    await expect(deleteSessionRecordings("../x")).rejects.toThrow();
  });
});
