import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatMediaTimestamp } from "@/lib/media/audio-pipeline";
import {
  deleteMediaJob,
  isValidJobId,
  listResumableMediaJobs,
  loadMediaJobManifest,
  saveMediaJobManifest,
  type MediaJobManifest,
} from "@/lib/media/job-store";
import {
  extractFilenameFromContentDisposition,
  extractGoogleDriveConfirmUrl,
  parseMediaUrl,
  sanitizeTitleFromFilename,
} from "@/lib/media/sources";

describe("parseMediaUrl", () => {
  it("parses standard YouTube watch URLs", () => {
    const res = parseMediaUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s");
    expect(res).toEqual({
      kind: "youtube",
      externalId: "dQw4w9WgXcQ",
      normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
  });

  it("parses youtu.be, shorts, and live URLs", () => {
    expect(parseMediaUrl("https://youtu.be/dQw4w9WgXcQ?si=abc")).toEqual({
      kind: "youtube",
      externalId: "dQw4w9WgXcQ",
      normalizedUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });

    expect(parseMediaUrl("https://www.youtube.com/shorts/abcdefghijk")).toEqual({
      kind: "youtube",
      externalId: "abcdefghijk",
      normalizedUrl: "https://www.youtube.com/watch?v=abcdefghijk",
    });

    expect(parseMediaUrl("https://m.youtube.com/live/1234567890_")).toEqual({
      kind: "youtube",
      externalId: "1234567890_",
      normalizedUrl: "https://www.youtube.com/watch?v=1234567890_",
    });
  });

  it("parses Google Drive share and uc URLs", () => {
    const fileId = "1A2B3C4D5E6F7G8H9I0J_klmno";
    expect(
      parseMediaUrl(`https://drive.google.com/file/d/${fileId}/view?usp=sharing`)
    ).toEqual({
      kind: "google_drive",
      externalId: fileId,
      normalizedUrl: `https://drive.google.com/file/d/${fileId}/view`,
    });

    expect(
      parseMediaUrl(`https://drive.google.com/open?id=${fileId}`)
    ).toEqual({
      kind: "google_drive",
      externalId: fileId,
      normalizedUrl: `https://drive.google.com/file/d/${fileId}/view`,
    });

    expect(
      parseMediaUrl(
        `https://drive.usercontent.google.com/download?id=${fileId}&export=download`
      )
    ).toEqual({
      kind: "google_drive",
      externalId: fileId,
      normalizedUrl: `https://drive.google.com/file/d/${fileId}/view`,
    });
  });

  it("rejects arbitrary hosts, localhost, and non-http schemes (SSRF protection)", () => {
    expect(parseMediaUrl("http://127.0.0.1:8080/video.mp4")).toBeNull();
    expect(parseMediaUrl("http://169.254.169.254/latest/meta-data")).toBeNull();
    expect(parseMediaUrl("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseMediaUrl("file:///etc/passwd")).toBeNull();
    expect(parseMediaUrl("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(parseMediaUrl("https://drive.google.com/drive/my-drive")).toBeNull();
  });
});

describe("media helpers", () => {
  it("formats media timestamps cleanly", () => {
    expect(formatMediaTimestamp(0)).toBe("00:00");
    expect(formatMediaTimestamp(45)).toBe("00:45");
    expect(formatMediaTimestamp(125)).toBe("02:05");
    expect(formatMediaTimestamp(3661)).toBe("01:01:01");
  });

  it("sanitizes title from filenames", () => {
    expect(sanitizeTitleFromFilename("ceramah_dharma-2026.mp4")).toBe(
      "ceramah dharma 2026"
    );
    expect(sanitizeTitleFromFilename("/tmp/meeting__notes.MOV")).toBe(
      "meeting notes"
    );
  });

  it("extracts filename from Content-Disposition", () => {
    expect(
      extractFilenameFromContentDisposition(
        'attachment; filename="ceramah.mp4"; filename*=UTF-8\'\'Ceramah%20Dharma.mp4'
      )
    ).toBe("Ceramah Dharma.mp4");
    expect(
      extractFilenameFromContentDisposition('attachment; filename="video.mov"')
    ).toBe("video.mov");
    expect(extractFilenameFromContentDisposition(null)).toBeNull();
  });

  it("extracts Google Drive large-file confirm URL from HTML form", () => {
    const html = `
      <form id="download-form" action="https://drive.usercontent.google.com/download" method="get">
        <input type="hidden" name="id" value="1A2B3C4D5E6F7G8H">
        <input type="hidden" name="confirm" value="t">
        <input type="hidden" name="uuid" value="abc-123-uuid">
      </form>
    `;
    const url = extractGoogleDriveConfirmUrl(html, "1A2B3C4D5E6F7G8H");
    expect(url).toContain("https://drive.usercontent.google.com/download");
    expect(url).toContain("id=1A2B3C4D5E6F7G8H");
    expect(url).toContain("confirm=t");
    expect(url).toContain("uuid=abc-123-uuid");
  });
});

describe("media job store (checkpoint & resume)", () => {
  it("validates job IDs against path traversal", () => {
    expect(isValidJobId("job_1234567890abcdef")).toBe(true);
    expect(isValidJobId("../etc/passwd")).toBe(false);
    expect(isValidJobId("a/b")).toBe(false);
    expect(isValidJobId("short")).toBe(false);
  });

  it("saves, lists, updates, and deletes resumable job manifests", async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "dadaotalk-test-jobs-"));
    const prevDir = process.env.MEDIA_JOBS_DIR;
    process.env.MEDIA_JOBS_DIR = tmpRoot;
    try {
      const manifest: MediaJobManifest = {
        jobId: "job_test_resume_01",
        sessionId: "ses_abc123",
        roomCode: "AB12CD",
        title: "Ceramah Test",
        sourceKind: "youtube",
        sourceLabel: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        mode: "mimbar",
        direction: "auto",
        contextNotes: "",
        includePinyin: true,
        durationSec: 3600,
        totalChunks: 120,
        nextChunkIndex: 55,
        lastSeq: 55,
        status: "failed",
        lastError: "Connection timeout",
        chunks: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveMediaJobManifest(manifest);
      const loaded = await loadMediaJobManifest("job_test_resume_01");
      expect(loaded?.nextChunkIndex).toBe(55);
      expect(loaded?.status).toBe("failed");

      const list = await listResumableMediaJobs();
      expect(list.some((j) => j.jobId === "job_test_resume_01")).toBe(true);

      await deleteMediaJob("job_test_resume_01");
      expect(await loadMediaJobManifest("job_test_resume_01")).toBeNull();
    } finally {
      if (prevDir === undefined) delete process.env.MEDIA_JOBS_DIR;
      else process.env.MEDIA_JOBS_DIR = prevDir;
      await rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
