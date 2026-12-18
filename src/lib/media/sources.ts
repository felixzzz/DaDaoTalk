import { execFile } from "node:child_process";
import { constants as fsConstants } from "node:fs";
import { access, createWriteStream } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const accessAsync = promisify(access);

export type MediaSourceKind = "upload" | "youtube" | "google_drive";

export interface ParsedMediaUrl {
  kind: "youtube" | "google_drive";
  normalizedUrl: string;
  externalId: string;
}

export interface DownloadedMediaInfo {
  filePath: string;
  title: string;
  sourceKind: MediaSourceKind;
  sourceLabel: string;
  durationSec?: number;
  sizeBytes: number;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
]);

const GOOGLE_DRIVE_HOSTS = new Set([
  "drive.google.com",
  "drive.usercontent.google.com",
  "docs.google.com",
]);

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const GDRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;

export const ALLOWED_MEDIA_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".m4v",
  ".avi",
  ".mpeg",
  ".mpg",
  ".3gp",
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".ogg",
  ".opus",
  ".flac",
]);

export function getMaxUploadBytes(): number {
  const envMb = Number(process.env.MAX_VIDEO_UPLOAD_MB);
  const mb =
    Number.isFinite(envMb) && envMb >= 10 && envMb <= 2048 ? envMb : 500;
  return Math.round(mb * 1024 * 1024);
}

export function getMaxMediaDurationSec(): number {
  const envMin = Number(process.env.MAX_VIDEO_DURATION_MIN);
  const minutes =
    Number.isFinite(envMin) && envMin >= 5 && envMin <= 360 ? envMin : 180;
  return Math.round(minutes * 60);
}

/**
 * Strictly validates and parses YouTube or Google Drive URLs.
 * Rejects arbitrary hosts, local/private IPs, or non-http(s) schemes (SSRF protection).
 */
export function parseMediaUrl(rawUrl: string): ParsedMediaUrl | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube
  if (YOUTUBE_HOSTS.has(host)) {
    let videoId = "";

    if (host === "youtu.be" || host === "www.youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
      videoId = seg;
    } else {
      const pathParts = parsed.pathname.split("/").filter(Boolean);
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v") ?? "";
      } else if (
        pathParts.length >= 2 &&
        (pathParts[0] === "shorts" ||
          pathParts[0] === "live" ||
          pathParts[0] === "embed" ||
          pathParts[0] === "v")
      ) {
        videoId = pathParts[1] ?? "";
      }
    }

    if (!YOUTUBE_ID_RE.test(videoId)) {
      return null;
    }

    return {
      kind: "youtube",
      externalId: videoId,
      normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  // Google Drive
  if (GOOGLE_DRIVE_HOSTS.has(host)) {
    let fileId = "";
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch?.[1]) {
      fileId = fileMatch[1];
    } else {
      const idParam = parsed.searchParams.get("id");
      if (idParam) {
        fileId = idParam;
      }
    }

    if (!GDRIVE_ID_RE.test(fileId)) {
      return null;
    }

    return {
      kind: "google_drive",
      externalId: fileId,
      normalizedUrl: `https://drive.google.com/file/d/${fileId}/view`,
    };
  }

  return null;
}

export function sanitizeTitleFromFilename(filename: string): string {
  const base = path.basename(filename).replace(/\.[^.]+$/, "");
  const cleaned = base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.slice(0, 180) || "Video Transkrip";
}

export function extractFilenameFromContentDisposition(
  header: string | null
): string | null {
  if (!header) return null;

  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
    } catch {
      // fall through
    }
  }

  const basicMatch = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (basicMatch?.[1]) {
    return basicMatch[1].trim();
  }

  return null;
}

export function extractGoogleDriveConfirmUrl(
  html: string,
  fileId: string
): string | null {
  // Modern drive.usercontent.google.com virus-scan warning form
  const actionMatch = html.match(/action="(https:\/\/drive\.usercontent\.google\.com\/download[^"]*)"/i);
  const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
  const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
  const idMatch = html.match(/name="id"\s+value="([^"]+)"/i);

  if (actionMatch?.[1] && (confirmMatch?.[1] || uuidMatch?.[1])) {
    const url = new URL(actionMatch[1].replace(/&amp;/g, "&"));
    url.searchParams.set("id", idMatch?.[1] || fileId);
    url.searchParams.set("export", "download");
    if (confirmMatch?.[1]) url.searchParams.set("confirm", confirmMatch[1]);
    if (uuidMatch?.[1]) url.searchParams.set("uuid", uuidMatch[1]);
    return url.toString();
  }

  // Legacy confirm link pattern
  const legacyMatch = html.match(/confirm=([0-9A-Za-z_-]+)/);
  if (legacyMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=${encodeURIComponent(legacyMatch[1])}`;
  }

  return null;
}

const binaryCache = new Map<string, string | null>();

export async function resolveBinary(
  name: "ffmpeg" | "ffprobe" | "yt-dlp"
): Promise<string | null> {
  if (binaryCache.has(name)) {
    return binaryCache.get(name) ?? null;
  }

  const envMap: Record<typeof name, string | undefined> = {
    ffmpeg: process.env.FFMPEG_PATH,
    ffprobe: process.env.FFPROBE_PATH,
    "yt-dlp": process.env.YT_DLP_PATH,
  };

  const candidates: string[] = [];
  if (envMap[name]?.trim()) {
    candidates.push(envMap[name]!.trim());
  }

  const home = os.homedir();
  const extraDirs = [
    "/opt/homebrew/bin",
    "/usr/local/bin",
    path.join(home, ".local/bin"),
    "/usr/bin",
    "/bin",
  ];

  const pathDirs = (process.env.PATH ?? "")
    .split(path.delimiter)
    .filter(Boolean);

  for (const dir of [...pathDirs, ...extraDirs]) {
    candidates.push(path.join(dir, name));
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      await accessAsync(candidate, fsConstants.X_OK);
      binaryCache.set(name, candidate);
      return candidate;
    } catch {
      // keep checking
    }
  }

  binaryCache.set(name, null);
  return null;
}

export async function saveUploadedMediaFile(
  file: File,
  workDir: string
): Promise<DownloadedMediaInfo> {
  const maxBytes = getMaxUploadBytes();
  if (file.size <= 0) {
    throw new Error("File video/audio kosong.");
  }
  if (file.size > maxBytes) {
    throw new Error(
      `Ukuran file (${Math.round(file.size / 1024 / 1024)} MB) melebihi batas maksimal ${Math.round(maxBytes / 1024 / 1024)} MB.`
    );
  }

  const ext = path.extname(file.name || "").toLowerCase();
  const isMediaMime =
    file.type.startsWith("video/") ||
    file.type.startsWith("audio/") ||
    file.type === "application/octet-stream" ||
    file.type === "";

  if (!isMediaMime || (ext && !ALLOWED_MEDIA_EXTENSIONS.has(ext))) {
    throw new Error(
      "Format file tidak didukung. Gunakan file video (MP4, MOV, MKV, WebM, AVI) atau audio (MP3, WAV, M4A, OGG)."
    );
  }

  await mkdir(workDir, { recursive: true });
  const safeExt = ALLOWED_MEDIA_EXTENSIONS.has(ext) ? ext : ".mp4";
  const destPath = path.join(workDir, `input${safeExt}`);

  if (typeof file.stream === "function") {
    const webStream = file.stream();
    const nodeStream = Readable.fromWeb(
      webStream as unknown as import("node:stream/web").ReadableStream
    );
    await pipeline(nodeStream, createWriteStream(destPath));
  } else {
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(destPath, buffer);
  }

  const info = await stat(destPath);
  return {
    filePath: destPath,
    title: sanitizeTitleFromFilename(file.name || "Video Upload"),
    sourceKind: "upload",
    sourceLabel: file.name || "Upload File",
    sizeBytes: info.size,
  };
}

export async function downloadYouTubeAudio(
  parsed: ParsedMediaUrl,
  workDir: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  }
): Promise<DownloadedMediaInfo> {
  const ytDlpPath = await resolveBinary("yt-dlp");
  if (!ytDlpPath) {
    throw new Error(
      "yt-dlp tidak ditemukan di server. Pastikan yt-dlp terinstal agar dapat memproses link YouTube."
    );
  }

  const ffmpegPath = await resolveBinary("ffmpeg");
  await mkdir(workDir, { recursive: true });

  options?.onProgress?.("Mengambil metadata video YouTube...");

  let title = `YouTube (${parsed.externalId})`;
  let durationSec: number | undefined;

  try {
    const { stdout } = await execFileAsync(
      ytDlpPath,
      [
        "--no-playlist",
        "--dump-single-json",
        "--no-warnings",
        "--skip-download",
        parsed.normalizedUrl,
      ],
      {
        timeout: 45_000,
        maxBuffer: 10 * 1024 * 1024,
        signal: options?.signal,
      }
    );
    const meta = JSON.parse(stdout) as {
      title?: string;
      duration?: number;
      is_live?: boolean;
    };
    if (meta.is_live) {
      throw new Error(
        "Siaran langsung (YouTube Live) yang sedang berlangsung tidak dapat diunduh. Gunakan fitur Studio Sesi langsung atau tunggu rekaman selesai."
      );
    }
    if (typeof meta.title === "string" && meta.title.trim()) {
      title = meta.title.trim().slice(0, 180);
    }
    if (typeof meta.duration === "number" && Number.isFinite(meta.duration)) {
      durationSec = meta.duration;
      const maxDuration = getMaxMediaDurationSec();
      if (durationSec > maxDuration) {
        throw new Error(
          `Durasi video (${Math.round(durationSec / 60)} menit) melebihi batas maksimal ${Math.round(maxDuration / 60)} menit.`
        );
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("melebihi batas")) {
      throw err;
    }
    if (err instanceof Error && err.message.includes("Siaran langsung")) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/private video|unavailable|Sign in/i.test(msg)) {
      throw new Error(
        "Video YouTube tidak dapat diakses (privat, dihapus, atau dibatasi usia)."
      );
    }
    // Continue to download attempt if metadata dump failed transiently
  }

  options?.onProgress?.(`Mengunduh audio dari YouTube: "${title}"...`);

  const maxMb = Math.round(getMaxUploadBytes() / (1024 * 1024));
  const outTemplate = path.join(workDir, "youtube_audio.%(ext)s");

  const baseArgs = [
    "--no-playlist",
    "--no-warnings",
    "--no-cache-dir",
    "--force-ipv4",
    "--retries",
    "3",
    "--fragment-retries",
    "3",
    "--max-filesize",
    `${maxMb}M`,
    "-o",
    outTemplate,
  ];

  if (ffmpegPath) {
    baseArgs.push("--ffmpeg-location", path.dirname(ffmpegPath));
  }

  // Fallback strategies to recover from YouTube CDN HTTP 403 Forbidden / SABR restrictions
  const downloadStrategies: Array<{ label: string; extraArgs: string[] }> = [
    {
      label: "default",
      extraArgs: ["-f", "bestaudio/best"],
    },
    {
      label: "android/tv",
      extraArgs: [
        "--extractor-args",
        "youtube:player_client=android,tv",
        "-f",
        "bestaudio/best",
      ],
    },
    {
      label: "mweb/web_safari",
      extraArgs: [
        "--extractor-args",
        "youtube:player_client=web_safari,mweb",
        "-f",
        "best/bestaudio",
      ],
    },
  ];

  let lastErrorMsg = "";
  let succeeded = false;

  for (let i = 0; i < downloadStrategies.length; i++) {
    const strategy = downloadStrategies[i];
    if (i > 0) {
      options?.onProgress?.(
        `YouTube menolak unduhan (403), mencoba jalur alternatif (${i + 1}/${downloadStrategies.length})...`
      );
    }

    const args = [...baseArgs, ...strategy.extraArgs, parsed.normalizedUrl];
    try {
      await execFileAsync(ytDlpPath, args, {
        timeout: 10 * 60_000,
        maxBuffer: 10 * 1024 * 1024,
        signal: options?.signal,
      });
      succeeded = true;
      break;
    } catch (err) {
      const stderr =
        err && typeof err === "object" && "stderr" in err
          ? String((err as { stderr?: unknown }).stderr ?? "")
          : "";
      const msg = stderr || (err instanceof Error ? err.message : String(err));
      if (/abort/i.test(msg)) {
        throw new Error("Pengunduhan YouTube dibatalkan.");
      }
      lastErrorMsg = msg;

      // Only retry with alternate player_client on 403 / format / stream errors
      const shouldRetry =
        /403|Forbidden|Requested format|Signature extraction|SABR|nsig/i.test(
          msg
        );
      if (!shouldRetry || i === downloadStrategies.length - 1) {
        break;
      }
    }
  }

  if (!succeeded) {
    throw new Error(
      `Gagal mengunduh audio YouTube: ${lastErrorMsg.split("\n").filter(Boolean).slice(-2).join(" ").slice(0, 260)}`
    );
  }

  const files = await readdir(workDir);
  const downloaded = files.find(
    (f) => f.startsWith("youtube_audio.") && !f.endsWith(".part")
  );
  if (!downloaded) {
    throw new Error("File audio YouTube tidak ditemukan setelah proses unduh.");
  }

  const filePath = path.join(workDir, downloaded);
  const info = await stat(filePath);

  return {
    filePath,
    title,
    sourceKind: "youtube",
    sourceLabel: parsed.normalizedUrl,
    durationSec,
    sizeBytes: info.size,
  };
}

async function streamResponseToFile(
  response: Response,
  destPath: string,
  maxBytes: number,
  signal?: AbortSignal
): Promise<number> {
  if (!response.body) {
    throw new Error("Respons unduhan tidak memiliki isi.");
  }

  const reader = response.body.getReader();
  const writer = createWriteStream(destPath);
  let totalBytes = 0;

  try {
    while (true) {
      if (signal?.aborted) {
        throw new Error("Proses unduh dibatalkan.");
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          throw new Error(
            `Ukuran file melebihi batas maksimal ${Math.round(maxBytes / 1024 / 1024)} MB.`
          );
        }
        if (!writer.write(value)) {
          await new Promise<void>((resolve, reject) => {
            writer.once("drain", resolve);
            writer.once("error", reject);
          });
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
    return totalBytes;
  } catch (err) {
    writer.destroy();
    throw err;
  }
}

export async function downloadGoogleDriveMedia(
  parsed: ParsedMediaUrl,
  workDir: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (message: string) => void;
  }
): Promise<DownloadedMediaInfo> {
  await mkdir(workDir, { recursive: true });
  const maxBytes = getMaxUploadBytes();
  const initialUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(parsed.externalId)}&export=download&confirm=t`;

  options?.onProgress?.("Menghubungi Google Drive untuk mengunduh file...");

  let res = await fetch(initialUrl, {
    method: "GET",
    redirect: "follow",
    signal: options?.signal,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error(
      "File Google Drive tidak dapat diakses (privat). Ubah izin berbagi menjadi 'Siapa saja yang memiliki link (Anyone with the link)' lalu coba lagi."
    );
  }
  if (res.status === 404) {
    throw new Error(
      "File Google Drive tidak ditemukan. Periksa kembali link yang dimasukkan."
    );
  }
  if (!res.ok) {
    throw new Error(`Gagal mengunduh dari Google Drive (HTTP ${res.status}).`);
  }

  let contentType = (res.headers.get("content-type") ?? "").toLowerCase();

  // Handle Google Drive HTML interstitial (virus scan confirmation or login page)
  if (contentType.includes("text/html")) {
    const html = await res.text();
    if (/accounts\.google\.com|ServiceLogin|You need access|Request access/i.test(html)) {
      throw new Error(
        "File Google Drive bersifat privat. Ubah akses berbagi menjadi 'Siapa saja yang memiliki link (Anyone with the link)'."
      );
    }

    const confirmUrl = extractGoogleDriveConfirmUrl(html, parsed.externalId);
    if (confirmUrl) {
      options?.onProgress?.("Mengonfirmasi unduhan file besar Google Drive...");
      res = await fetch(confirmUrl, {
        method: "GET",
        redirect: "follow",
        signal: options?.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        },
      });
      contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    }
  }

  // Fallback to yt-dlp if Google Drive still returned HTML
  if (!res.ok || contentType.includes("text/html")) {
    const ytDlpPath = await resolveBinary("yt-dlp");
    if (ytDlpPath) {
      options?.onProgress?.("Mengunduh media Google Drive via yt-dlp...");
      const outTemplate = path.join(workDir, "gdrive_media.%(ext)s");
      try {
        await execFileAsync(
          ytDlpPath,
          [
            "--no-warnings",
            "--max-filesize",
            `${Math.round(maxBytes / (1024 * 1024))}M`,
            "-o",
            outTemplate,
            parsed.normalizedUrl,
          ],
          {
            timeout: 10 * 60_000,
            maxBuffer: 10 * 1024 * 1024,
            signal: options?.signal,
          }
        );
        const files = await readdir(workDir);
        const downloaded = files.find(
          (f) => f.startsWith("gdrive_media.") && !f.endsWith(".part")
        );
        if (downloaded) {
          const filePath = path.join(workDir, downloaded);
          const info = await stat(filePath);
          return {
            filePath,
            title: `Google Drive (${parsed.externalId.slice(0, 8)})`,
            sourceKind: "google_drive",
            sourceLabel: parsed.normalizedUrl,
            sizeBytes: info.size,
          };
        }
      } catch {
        // Fall through to helpful error message
      }
    }

    throw new Error(
      "Google Drive tidak mengembalikan file media langsung. Pastikan link mengarah ke file video/audio publik ('Siapa saja yang memiliki link') dan kuota unduhan file tidak sedang dibatasi Google."
    );
  }

  const headerFilename = extractFilenameFromContentDisposition(
    res.headers.get("content-disposition")
  );
  const extFromHeader = headerFilename
    ? path.extname(headerFilename).toLowerCase()
    : "";
  const safeExt = ALLOWED_MEDIA_EXTENSIONS.has(extFromHeader)
    ? extFromHeader
    : ".mp4";
  const destPath = path.join(workDir, `gdrive_input${safeExt}`);

  options?.onProgress?.("Mengunduh file media dari Google Drive...");
  const sizeBytes = await streamResponseToFile(
    res,
    destPath,
    maxBytes,
    options?.signal
  );

  if (sizeBytes < 1024) {
    throw new Error("File yang diunduh dari Google Drive terlalu kecil atau rusak.");
  }

  const title = headerFilename
    ? sanitizeTitleFromFilename(headerFilename)
    : `Google Drive (${parsed.externalId.slice(0, 8)})`;

  return {
    filePath: destPath,
    title,
    sourceKind: "google_drive",
    sourceLabel: parsed.normalizedUrl,
    sizeBytes,
  };
}
