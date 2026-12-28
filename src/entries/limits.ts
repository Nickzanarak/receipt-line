import { and, eq, gte, notInArray } from "drizzle-orm";
import { aiUsage, businesses } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { AI_UNAVAILABLE, NOTE, NOTE_UNCLEAR, SAVED } from "@/entries/ai-usage";
import { type IsoDate, startOfDay, todayInBangkok } from "@/lib/thai-date";

/** Pictures a day that cost money and gave no entry with an amount. */
export const USELESS_PER_DAY = 20;

export interface Limits {
  /** Bills per month. */
  quota: number;
  /** Bills saved this month. */
  used: number;
  reached: "quota" | "useless" | null;
}

/**
 * What this business may still have read. Months and days begin at midnight in
 * Thailand. `reading` is how many bills are being read now and not yet counted.
 */
export async function billLimits(tx: Tx, businessId: string, now = new Date(), reading = 0): Promise<Limits> {
  const today = todayInBangkok(now);
  const count = (since: IsoDate, outcome: ReturnType<typeof eq>) =>
    tx.$count(
      aiUsage,
      and(eq(aiUsage.businessId, businessId), gte(aiUsage.createdAt, startOfDay(since)), outcome),
    );
  const [{ quota }] = await tx
    .select({ quota: businesses.monthlyQuota })
    .from(businesses)
    .where(eq(businesses.id, businessId));
  const used = await count(`${today.slice(0, 8)}01`, eq(aiUsage.outcome, SAVED));
  const useless = await count(today, notInArray(aiUsage.outcome, [SAVED, NOTE, NOTE_UNCLEAR, AI_UNAVAILABLE]));
  const reached = used + reading >= quota ? "quota" : useless + reading >= USELESS_PER_DAY ? "useless" : null;
  return { quota, used, reached };
}
