import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import type { Db } from "@/db/scope";
import { SUPABASE_CA } from "@/db/supabase-ca";
import type { Env } from "@/lib/env";

/** Where `npm run db:dev` serves the database for development. */
export const DEV_URL = "postgres://postgres@127.0.0.1:54329/postgres";

// `next dev` loads this file again after every change. One pool is enough.
const kept = globalThis as { receiptDb?: Db };

/** The database of the running app. Use it through withScope. */
export function getDb(): Db {
  return (kept.receiptDb ??= connect(databaseUrl(process.env)));
}

export function databaseUrl(env: Env): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.NODE_ENV === "development") return DEV_URL;
  throw new Error("DATABASE_URL is not set");
}

export function connect(url: string) {
  const isLocal = ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
  const client = postgres(url, {
    ssl: isLocal ? false : { ca: SUPABASE_CA, rejectUnauthorized: true },
    // Supabase's transaction pooler gives every transaction another connection,
    // so it supports neither prepared statements nor pipelining.
    prepare: false,
    max_pipeline: 1,
    // It would look up our own types on a second connection while the first one
    // waits. With all connections waiting, nobody would ever get an answer.
    fetch_types: false,
    max: 5,
    idle_timeout: 20,
  });
  return drizzle(client, { schema, casing: "snake_case" });
}
