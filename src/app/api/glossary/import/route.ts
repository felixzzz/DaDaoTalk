import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { resetGlossaryToDefault } from "@/db/ensure-glossary";
import { glossaryTerms } from "@/db/schema";
import { invalidateGlossaryCache } from "@/lib/cache";
import { createId } from "@/lib/id";

export const dynamic = "force-dynamic";

const glossaryItemSchema = z.object({
  termId: z
    .string({ required_error: "Istilah Bahasa Indonesia wajib diisi." })
    .trim()
    .min(1, "Istilah Bahasa Indonesia tidak boleh kosong.")
    .max(200),
  termZhTw: z
    .string({ required_error: "Istilah 繁體中文 wajib diisi." })
    .trim()
    .min(1, "Istilah 繁體中文 tidak boleh kosong.")
    .max(200),
  pinyin: z.string().trim().max(200).optional().default(""),
  category: z
    .enum([
      "yiguandao",
      "buddha_dharma",
      "confucianism",
      "construction",
      "general",
    ])
    .optional()
    .default("general"),
  notes: z.string().trim().max(1000).optional().default(""),
  isActive: z.boolean().optional().default(true),
});

const importPayloadSchema = z.union([
  z.object({
    action: z.literal("reset_defaults"),
  }),
  z.object({
    items: z
      .array(glossaryItemSchema)
      .min(1, "Daftar istilah impor tidak boleh kosong.")
      .max(1000, "Maksimal 1000 istilah dalam satu kali impor."),
  }),
]);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = importPayloadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Format data impor kamus tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    if ("action" in parsed.data && parsed.data.action === "reset_defaults") {
      const added = await resetGlossaryToDefault();
      invalidateGlossaryCache();
      return NextResponse.json({
        ok: true,
        action: "reset_defaults",
        added,
        message:
          added > 0
            ? `Berhasil menambahkan ${added} istilah bawaan yang belum ada.`
            : "Semua istilah bawaan sudah tersedia di kamus.",
      });
    }

    const items = "items" in parsed.data ? parsed.data.items : [];
    const db = getDb();
    const existing = await db.select().from(glossaryTerms);
    const existingByKey = new Map(
      existing.map((e) => [`${e.termId.toLowerCase()}::${e.termZhTw}`, e])
    );

    let added = 0;
    let updated = 0;
    const toInsert: Array<typeof glossaryTerms.$inferInsert> = [];

    for (const item of items) {
      const key = `${item.termId.toLowerCase()}::${item.termZhTw}`;
      const match = existingByKey.get(key);
      if (match) {
        await db
          .update(glossaryTerms)
          .set({
            pinyin: item.pinyin || match.pinyin,
            category: item.category,
            notes: item.notes || match.notes,
            isActive: item.isActive,
            updatedAt: new Date(),
          })
          .where(eq(glossaryTerms.id, match.id));
        updated++;
      } else {
        const newRow: typeof glossaryTerms.$inferInsert = {
          id: createId("gls"),
          termId: item.termId,
          termZhTw: item.termZhTw,
          pinyin: item.pinyin,
          category: item.category,
          notes: item.notes,
          isActive: item.isActive,
          updatedAt: new Date(),
        };
        toInsert.push(newRow);
        existingByKey.set(key, {
          ...newRow,
          pinyin: newRow.pinyin ?? "",
          category: newRow.category ?? "general",
          notes: newRow.notes ?? "",
          isActive: newRow.isActive ?? true,
          updatedAt: newRow.updatedAt ?? new Date(),
        });
        added++;
      }
    }

    if (toInsert.length > 0) {
      await db.insert(glossaryTerms).values(toInsert);
    }

    invalidateGlossaryCache();
    return NextResponse.json({
      ok: true,
      added,
      updated,
      message: `Impor selesai: ${added} istilah ditambahkan, ${updated} istilah diperbarui.`,
    });
  } catch (error) {
    console.error("POST /api/glossary/import error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal mengimpor kamus istilah.",
      },
      { status: 500 }
    );
  }
}
