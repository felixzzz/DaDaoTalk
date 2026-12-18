import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import { glossaryTerms, type GlossaryCategory } from "@/db/schema";
import { invalidateGlossaryCache } from "@/lib/cache";
import { createId } from "@/lib/id";

export const dynamic = "force-dynamic";

const GLOSSARY_CATEGORIES = [
  "yiguandao",
  "buddha_dharma",
  "confucianism",
  "construction",
  "general",
] as const;

const createGlossarySchema = z.object({
  termId: z
    .string({ required_error: "Istilah Bahasa Indonesia wajib diisi." })
    .trim()
    .min(1, "Istilah Bahasa Indonesia tidak boleh kosong.")
    .max(200, "Istilah Bahasa Indonesia maksimal 200 karakter."),
  termZhTw: z
    .string({ required_error: "Istilah 繁體中文 wajib diisi." })
    .trim()
    .min(1, "Istilah 繁體中文 tidak boleh kosong.")
    .max(200, "Istilah 繁體中文 maksimal 200 karakter."),
  pinyin: z.string().trim().max(200).optional().default(""),
  category: z.enum(GLOSSARY_CATEGORIES).optional().default("general"),
  notes: z.string().trim().max(1000).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

export async function GET(request: NextRequest) {
  try {
    await ensureGlossarySeeded();

    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const categoryParam = request.nextUrl.searchParams.get("category")?.trim() ?? "";

    const conditions = [];

    if (
      categoryParam &&
      categoryParam !== "all" &&
      (GLOSSARY_CATEGORIES as readonly string[]).includes(categoryParam)
    ) {
      conditions.push(
        eq(glossaryTerms.category, categoryParam as GlossaryCategory)
      );
    }

    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(glossaryTerms.termId, pattern),
          ilike(glossaryTerms.termZhTw, pattern),
          ilike(glossaryTerms.pinyin, pattern),
          ilike(glossaryTerms.notes, pattern)
        )
      );
    }

    const db = getDb();
    const terms =
      conditions.length > 0
        ? await db
            .select()
            .from(glossaryTerms)
            .where(and(...conditions))
            .orderBy(asc(glossaryTerms.category), asc(glossaryTerms.termId))
        : await db
            .select()
            .from(glossaryTerms)
            .orderBy(asc(glossaryTerms.category), asc(glossaryTerms.termId));

    return NextResponse.json({ terms });
  } catch (error) {
    console.error("GET /api/glossary error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memuat daftar kamus istilah.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = createGlossarySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data istilah kamus tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const [created] = await db
      .insert(glossaryTerms)
      .values({
        id: createId("gls"),
        termId: parsed.data.termId,
        termZhTw: parsed.data.termZhTw,
        pinyin: parsed.data.pinyin,
        category: parsed.data.category,
        notes: parsed.data.notes,
        isActive: parsed.data.isActive,
        updatedAt: new Date(),
      })
      .returning();

    invalidateGlossaryCache();
    return NextResponse.json({ term: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/glossary error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menambahkan istilah baru ke kamus.",
      },
      { status: 500 }
    );
  }
}
