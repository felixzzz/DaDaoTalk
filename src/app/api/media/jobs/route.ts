import { NextResponse } from "next/server";
import { listResumableMediaJobs } from "@/lib/media/job-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const jobs = await listResumableMediaJobs();
    return NextResponse.json({
      jobs: jobs.map((j) => ({
        jobId: j.jobId,
        sessionId: j.sessionId,
        roomCode: j.roomCode,
        title: j.title,
        sourceKind: j.sourceKind,
        sourceLabel: j.sourceLabel,
        mode: j.mode,
        direction: j.direction,
        durationSec: j.durationSec,
        totalChunks: j.totalChunks,
        completedChunks: j.nextChunkIndex,
        status: j.status,
        lastError: j.lastError ?? null,
        updatedAt: j.updatedAt,
      })),
    });
  } catch (error) {
    console.error("GET /api/media/jobs error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar pekerjaan tertunda." },
      { status: 500 }
    );
  }
}
