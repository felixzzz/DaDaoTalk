import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  postgresClient?: ReturnType<typeof postgres>;
};

function getClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL belum dikonfigurasi. Silakan isi DATABASE_URL di .env.local."
    );
  }
  if (!globalForDb.postgresClient) {
    globalForDb.postgresClient = postgres(url, {
      max: 10,
      idle_timeout: 20,
      max_lifetime: 60 * 5,
      connect_timeout: 15,
    });
  }
  return globalForDb.postgresClient;
}

export function getDb() {
  return drizzle(getClient(), { schema });
}

export type AppDb = ReturnType<typeof getDb>;
