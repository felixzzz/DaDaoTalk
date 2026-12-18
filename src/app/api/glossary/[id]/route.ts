import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { glossaryTerms } from "@/db/schema";
import { invalidateGlossaryCache } from "@/lib/cache";

export const dynamic = "force-dynamic";

const updateGlossarySchema = z
  .object({
    termId: z
      .string()
      .trim()
      .min(1, "Istilah Bahasa Indonesia tidak boleh kosong.")
      .max(200)
      .optional(),
    termZhTw: z
      .string()
      .trim()
      .min(1, "Istilah 繁體中文 tidak boleh kosong.")
      .max(200)
      .optional(),
    pinyin: z.string().trim().max(200).optional(),
    category: z
      .enum([
        "yiguandao",
        "buddha_dharma",
        "confucianism",
        "construction",
        "general",
      ])
      .optional(),
    notes: z.string().trim().max(1000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.termId !== undefined ||
      data.termZhTw !== undefined ||
      data.pinyin !== undefined ||
      data.category !== undefined ||
      data.notes !== undefined ||
      data.isActive !== undefined,
    { message: "Minimal satu kolom harus diisi untuk pembaruan istilah." }
  );

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateGlossarySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Data pembaruan istilah tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const updateValues: Partial<typeof glossaryTerms.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.termId !== undefined) updateValues.termId = parsed.data.termId;
    if (parsed.data.termZhTw !== undefined)
      updateValues.termZhTw = parsed.data.termZhTw;
    if (parsed.data.pinyin !== undefined) updateValues.pinyin = parsed.data.pinyin;
    if (parsed.data.category !== undefined)
      updateValues.category = parsed.data.category;
    if (parsed.data.notes !== undefined) updateValues.notes = parsed.data.notes;
    if (parsed.data.isActive !== undefined)
      updateValues.isActive = parsed.data.isActive;

    const [updated] = await db
      .update(glossaryTerms)
      .set(updateValues)
      .where(eq(glossaryTerms.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: "Istilah kamus tidak ditemukan." },
        { status: 404 }
      );
    }

    invalidateGlossaryCache();
    return NextResponse.json({ term: updated });
  } catch (error) {
    console.error("PATCH /api/glossary/[id] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal memperbarui istilah kamus.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const [deleted] = await db
      .delete(glossaryTerms)
      .where(eq(glossaryTerms.id, id))
      .returning({ id: glossaryTerms.id });

    if (!deleted) {
      return NextResponse.json(
        { error: "Istilah kamus tidak ditemukan." },
        { status: 404 }
      );
    }

    invalidateGlossaryCache();
    return NextResponse.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error("DELETE /api/glossary/[id] error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal menghapus istilah kamus.",
      },
      { status: 500 }
    );
  }
}
