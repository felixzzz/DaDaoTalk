import { NextResponse } from "next/server";
import {
  getMaxMediaDurationSec,
  getMaxUploadBytes,
  resolveBinary,
} from "@/lib/media/sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const [ffmpeg, ffprobe, ytDlp] = await Promise.all([
    resolveBinary("ffmpeg"),
    resolveBinary("ffprobe"),
    resolveBinary("yt-dlp"),
  ]);

  return NextResponse.json({
    ffmpegAvailable: Boolean(ffmpeg && ffprobe),
    ytDlpAvailable: Boolean(ytDlp),
    maxUploadMb: Math.round(getMaxUploadBytes() / (1024 * 1024)),
    maxDurationMin: Math.round(getMaxMediaDurationSec() / 60),
  });
}
