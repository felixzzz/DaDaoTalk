import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureGlossarySeeded } from "@/db/ensure-glossary";
import { glossaryTerms, sessions } from "@/db/schema";
import type { GlossaryItemForPrompt } from "@/lib/ai/types";

const GLOSSARY_TTL_MS = 30_000;
const SESSION_TTL_MS = 15_000;

export type SessionRow = typeof sessions.$inferSelect;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface GlobalCacheStore {
  glossary?: CacheEntry<GlossaryItemForPrompt[]>;
  sessions: Map<string, CacheEntry<SessionRow>>;
}

const globalForCache = globalThis as typeof globalThis & {
  __dadaotalkCache?: GlobalCacheStore;
};

function getCacheStore(): GlobalCacheStore {
  if (!globalForCache.__dadaotalkCache) {
    globalForCache.__dadaotalkCache = {
      sessions: new Map(),
    };
  }
  return globalForCache.__dadaotalkCache;
}

export async function getCachedActiveGlossary(): Promise<
  GlossaryItemForPrompt[]
> {
  const store = getCacheStore();
  const now = Date.now();
  if (store.glossary && store.glossary.expiresAt > now) {
    return store.glossary.value;
  }

  await ensureGlossarySeeded();
  const db = getDb();
  const rows = await db
    .select({
      termId: glossaryTerms.termId,
      termZhTw: glossaryTerms.termZhTw,
      pinyin: glossaryTerms.pinyin,
      category: glossaryTerms.category,
      notes: glossaryTerms.notes,
    })
    .from(glossaryTerms)
    .where(eq(glossaryTerms.isActive, true));

  store.glossary = {
    value: rows,
    expiresAt: Date.now() + GLOSSARY_TTL_MS,
  };
  return rows;
}

export function invalidateGlossaryCache(): void {
  const store = getCacheStore();
  store.glossary = undefined;
}

export async function getCachedSession(id: string): Promise<SessionRow | null> {
  const store = getCacheStore();
  const now = Date.now();
  const hit = store.sessions.get(id);
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }

  const db = getDb();
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, id))
    .limit(1);

  if (!session) {
    store.sessions.delete(id);
    return null;
  }

  store.sessions.set(id, {
    value: session,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return session;
}

export function invalidateSessionCache(id: string): void {
  const store = getCacheStore();
  store.sessions.delete(id);
}
