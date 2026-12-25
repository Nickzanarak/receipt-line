import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import type { Db } from "@/db/scope";

/** Where `npm run db:dev` serves the database for development. */
const DEV_URL = "postgres://postgres@127.0.0.1:54329/postgres";

// `next dev` loads this file again after every change. One pool is enough.
const kept = globalThis as { receiptDb?: Db };

/** The database of the running app. Use it through withScope. */
export function getDb(): Db {
  return (kept.receiptDb ??= connect(databaseUrl(process.env)));
}

export function databaseUrl(env: { DATABASE_URL?: string; NODE_ENV?: string }): string {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.NODE_ENV === "development") return DEV_URL;
  throw new Error("DATABASE_URL is not set");
}

function connect(url: string): Db {
  const isLocal = ["127.0.0.1", "localhost"].includes(new URL(url).hostname);
  const client = postgres(url, {
    ssl: isLocal ? false : "require",
    // Supabase's transaction pooler gives every transaction another connection,
    // so it supports neither prepared statements nor pipelining.
    prepare: false,
    max_pipeline: 1,
    max: 5,
    idle_timeout: 20,
  });
  return drizzle(client, { schema, casing: "snake_case" });
}
