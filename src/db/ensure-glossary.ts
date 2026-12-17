import { count } from "drizzle-orm";
import { getDb } from "./index";
import { glossaryTerms } from "./schema";
import { DEFAULT_GLOSSARY_SEED } from "./seed-glossary";
import { createId } from "@/lib/id";

let seededPromise: Promise<void> | null = null;

export async function ensureGlossarySeeded(): Promise<void> {
  if (!seededPromise) {
    seededPromise = (async () => {
      const db = getDb();
      const [row] = await db.select({ value: count() }).from(glossaryTerms);
      if ((row?.value ?? 0) === 0) {
        await db.insert(glossaryTerms).values(
          DEFAULT_GLOSSARY_SEED.map((entry) => ({
            id: createId("gls"),
            termId: entry.termId,
            termZhTw: entry.termZhTw,
            pinyin: entry.pinyin,
            category: entry.category,
            notes: entry.notes,
            isActive: true,
          }))
        );
      }
    })().catch((err) => {
      seededPromise = null;
      throw err;
    });
  }
  return seededPromise;
}

export async function resetGlossaryToDefault(): Promise<number> {
  const db = getDb();
  const existing = await db.select().from(glossaryTerms);
  const existingKeys = new Set(
    existing.map((e) => `${e.termId.toLowerCase()}::${e.termZhTw}`)
  );

  const missing = DEFAULT_GLOSSARY_SEED.filter(
    (entry) => !existingKeys.has(`${entry.termId.toLowerCase()}::${entry.termZhTw}`)
  );

  if (missing.length > 0) {
    await db.insert(glossaryTerms).values(
      missing.map((entry) => ({
        id: createId("gls"),
        termId: entry.termId,
        termZhTw: entry.termZhTw,
        pinyin: entry.pinyin,
        category: entry.category,
        notes: entry.notes,
        isActive: true,
      }))
    );
  }
  return missing.length;
}
