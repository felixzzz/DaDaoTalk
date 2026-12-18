import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  sessions,
  transcriptSegments,
  type SpeakerProfile,
} from "@/db/schema";
import { invalidateSessionCache } from "@/lib/cache";
import { emitSpeakerRenamed, emitSpeakersUpdated } from "@/lib/realtime";
import { pickNextSpeakerColor, SPEAKER_COLORS } from "@/lib/speakers";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

const speakerColorEnum = z.enum([
  "amber",
  "sky",
  "emerald",
  "violet",
  "rose",
  "teal",
  "orange",
  "indigo",
]);

const createSpeakerSchema = z.object({
  label: z
    .string({ required_error: "Nama pembicara wajib diisi." })
    .trim()
    .min(1, "Nama pembicara tidak boleh kosong.")
    .max(80, "Nama pembicara maksimal 80 karakter."),
  voiceHint: z.string().trim().max(200).optional().default(""),
  color: speakerColorEnum.optional(),
  channel: z.enum(["mic", "tab", "mixed", "unknown"]).optional(),
});

const updateSpeakerSchema = z.object({
  speakerId: z.string().trim().min(1, "ID pembicara wajib diisi."),
  label: z
    .string()
    .trim()
    .min(1, "Nama pembicara tidak boleh kosong.")
    .max(80, "Nama pembicara maksimal 80 karakter."),
  voiceHint: z.string().trim().max(200).optional(),
  color: speakerColorEnum.optional(),
});

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const [session] = await db
      .select({ id: sessions.id, speakers: sessions.speakers })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ speakers: session.speakers ?? [] });
  } catch (error) {
    console.error("GET /api/sessions/[id]/speakers error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar pembicara." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = createSpeakerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Data pembicara tidak valid.",
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const [session] = await db
      .select({ id: sessions.id, speakers: sessions.speakers })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const current: SpeakerProfile[] = Array.isArray(session.speakers)
      ? session.speakers
      : [];

    const existingSameLabel = current.find(
      (s) => s.label.trim().toLowerCase() === parsed.data.label.toLowerCase()
    );
    if (existingSameLabel) {
      return NextResponse.json(
        { speaker: existingSameLabel, speakers: current },
        { status: 200 }
      );
    }

    let nextNum = current.length + 1;
    let newId = `spk_${nextNum}`;
    while (current.some((s) => s.id === newId)) {
      nextNum += 1;
      newId = `spk_${nextNum}`;
    }

    const newSpeaker: SpeakerProfile = {
      id: newId,
      label: parsed.data.label,
      color:
        parsed.data.color && SPEAKER_COLORS.includes(parsed.data.color)
          ? parsed.data.color
          : pickNextSpeakerColor(current),
      voiceHint: parsed.data.voiceHint,
      ...(parsed.data.channel && parsed.data.channel !== "unknown"
        ? { channel: parsed.data.channel }
        : {}),
    };

    const updatedSpeakers = [...current, newSpeaker];
    await db
      .update(sessions)
      .set({ speakers: updatedSpeakers })
      .where(eq(sessions.id, id));

    invalidateSessionCache(id);
    emitSpeakersUpdated(id, updatedSpeakers);

    return NextResponse.json(
      { speaker: newSpeaker, speakers: updatedSpeakers },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/sessions/[id]/speakers error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan pembicara baru." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateSpeakerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pembaruan pembicara tidak valid.",
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const [session] = await db
      .select({ id: sessions.id, speakers: sessions.speakers })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const current: SpeakerProfile[] = Array.isArray(session.speakers)
      ? session.speakers
      : [];

    const idx = current.findIndex((s) => s.id === parsed.data.speakerId);
    let updatedSpeakers: SpeakerProfile[];
    if (idx >= 0) {
      updatedSpeakers = current.map((s) =>
        s.id === parsed.data.speakerId
          ? {
              ...s,
              label: parsed.data.label,
              ...(parsed.data.voiceHint !== undefined
                ? { voiceHint: parsed.data.voiceHint }
                : {}),
              ...(parsed.data.color !== undefined
                ? { color: parsed.data.color }
                : {}),
            }
          : s
      );
    } else {
      updatedSpeakers = [
        ...current,
        {
          id: parsed.data.speakerId,
          label: parsed.data.label,
          color: parsed.data.color ?? pickNextSpeakerColor(current),
          voiceHint: parsed.data.voiceHint ?? "",
        },
      ];
    }

    await Promise.all([
      db
        .update(sessions)
        .set({ speakers: updatedSpeakers })
        .where(eq(sessions.id, id)),
      db
        .update(transcriptSegments)
        .set({ speakerLabel: parsed.data.label })
        .where(
          and(
            eq(transcriptSegments.sessionId, id),
            eq(transcriptSegments.speakerId, parsed.data.speakerId)
          )
        ),
    ]);

    invalidateSessionCache(id);
    emitSpeakersUpdated(id, updatedSpeakers);
    emitSpeakerRenamed(id, parsed.data.speakerId, parsed.data.label);

    return NextResponse.json({ speakers: updatedSpeakers });
  } catch (error) {
    console.error("PATCH /api/sessions/[id]/speakers error:", error);
    return NextResponse.json(
      { error: "Gagal mengubah nama pembicara." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const speakerId = request.nextUrl.searchParams.get("speakerId")?.trim();
    if (!speakerId) {
      return NextResponse.json(
        { error: "Parameter speakerId wajib disertakan." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [session] = await db
      .select({ id: sessions.id, speakers: sessions.speakers })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!session) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan." },
        { status: 404 }
      );
    }

    const current: SpeakerProfile[] = Array.isArray(session.speakers)
      ? session.speakers
      : [];
    const updatedSpeakers = current.filter((s) => s.id !== speakerId);

    await db
      .update(sessions)
      .set({ speakers: updatedSpeakers })
      .where(eq(sessions.id, id));

    invalidateSessionCache(id);
    emitSpeakersUpdated(id, updatedSpeakers);

    return NextResponse.json({ speakers: updatedSpeakers });
  } catch (error) {
    console.error("DELETE /api/sessions/[id]/speakers error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus pembicara." },
      { status: 500 }
    );
  }
}
