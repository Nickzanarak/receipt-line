import { and, eq, gt, ne, sql } from "drizzle-orm";
import { files, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { billLimits } from "@/entries/limits";

/** Longer than a request may take. A request that broke down holds the file no longer than this. */
const CLAIMED_FOR = sql`now() + interval '130 seconds'`;

/**
 * Keeps a second request away from a file while the first one makes an entry of
 * it: both would pay for the AI, and one could delete what the other has saved.
 * `busy`: somebody has it. `full`: the files that are being read now may use up
 * the limits, so this one has to wait for them.
 */
export async function claimFile(tx: Tx, businessId: string, id: string): Promise<"ours" | "busy" | "full"> {
  // Two requests that come at the same moment must see each other.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${businessId}, 0))`);
  const isClaimed = gt(files.claimedUntil, sql`now()`);
  const mine = and(eq(files.businessId, businessId), eq(files.id, id));
  if ((await tx.$count(files, and(mine, isClaimed))) > 0) return "busy";
  // It has its entry already, so nothing will be read.
  if ((await tx.$count(transactions, and(eq(transactions.businessId, businessId), eq(transactions.fileId, id)))) > 0) return "ours";
  const others = await tx.$count(files, and(eq(files.businessId, businessId), ne(files.id, id), isClaimed));
  if (others > 0) {
    const { reached } = await billLimits(tx, businessId);
    if (!reached && (await billLimits(tx, businessId, new Date(), others)).reached) return "full";
  }
  await tx.update(files).set({ claimedUntil: CLAIMED_FOR }).where(mine);
  return "ours";
}

export async function releaseFile(tx: Tx, businessId: string, id: string): Promise<void> {
  await tx.update(files).set({ claimedUntil: null }).where(and(eq(files.businessId, businessId), eq(files.id, id)));
}
