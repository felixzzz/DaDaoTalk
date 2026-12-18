import { NextRequest, NextResponse } from "next/server";
import { deleteMediaJob, isValidJobId } from "@/lib/media/job-store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = { params: Promise<{ jobId: string }> };

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const { jobId } = await context.params;
  if (!isValidJobId(jobId)) {
    return NextResponse.json(
      { error: "ID pekerjaan tidak valid." },
      { status: 400 }
    );
  }

  await deleteMediaJob(jobId);
  return NextResponse.json({ ok: true });
}
