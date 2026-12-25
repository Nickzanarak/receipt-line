import { sql } from "drizzle-orm";
import { type PgDatabase, type PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import type * as schema from "@/db/schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Who is asking: a person who has logged in, or a job of ours for one business. */
export type Scope = { userId: string } | { businessId: string };

/**
 * The only way to read or write customer data. Tells the database who is
 * asking, and its policies (see schema.ts) hide everybody else's rows, even
 * when a query here forgets to.
 */
export function withScope<T>(db: Db, scope: Scope, run: (tx: Tx) => Promise<T>): Promise<T> {
  // The settings below would outlive an inner scope and change who the rest of
  // the outer one is.
  if (db instanceof PgTransaction) throw new Error("A scope cannot be opened inside another one");

  const { userId = "", businessId = "" } = scope as { userId?: string; businessId?: string };
  return db.transaction(async (tx) => {
    // All of this ends with the transaction. Supabase shares its connections
    // between requests, so nothing may stay behind.
    await tx.execute(sql`select set_config('role', 'app', true),
      set_config('app.user_id', ${userId}, true),
      set_config('app.business_id', ${businessId}, true)`);
    return run(tx);
  });
}
