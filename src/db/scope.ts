import { sql } from "drizzle-orm";
import { type PgDatabase, type PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import type * as schema from "@/db/schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Who is asking: a person who has logged in, a job of ours for one business, or
 * somebody of whom we only know so far who they are in a chat app.
 */
export type Scope =
  | { userId: string }
  | { businessId: string }
  | { identity: Pick<typeof schema.userIdentities.$inferSelect, "channel" | "externalId"> };

/**
 * The only way to read or write customer data. Tells the database who is
 * asking, and its policies (see schema.ts) hide everybody else's rows, even
 * when a query here forgets to.
 */
export function withScope<T>(db: Db, scope: Scope, run: (tx: Tx) => Promise<T>): Promise<T> {
  // The settings below would outlive an inner scope and change who the rest of
  // the outer one is.
  if (db instanceof PgTransaction) throw new Error("A scope cannot be opened inside another one");

  const settings = {
    "app.user_id": "userId" in scope ? scope.userId : "",
    "app.business_id": "businessId" in scope ? scope.businessId : "",
    "app.identity_channel": "identity" in scope ? scope.identity.channel : "",
    "app.identity_id": "identity" in scope ? scope.identity.externalId : "",
  };
  return db.transaction(async (tx) => {
    // All of this ends with the transaction. Supabase shares its connections
    // between requests, so nothing may stay behind.
    const set = Object.entries({ role: "app", ...settings }).map(
      ([name, value]) => sql`set_config(${name}, ${value}, true)`,
    );
    await tx.execute(sql`select ${sql.join(set, sql`, `)}`);
    return run(tx);
  });
}
