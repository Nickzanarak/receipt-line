import { costUsd } from "@/bill/pricing";
import type { Usage } from "@/bill/types";
import { aiUsage } from "@/db/schema";
import type { Tx } from "@/db/scope";

/** Writes down what a call to the AI cost. Nothing when no call was paid for. */
export async function noteUsage(tx: Tx, businessId: string, usage: Usage | null, outcome: string) {
  if (!usage) return;
  const { model, inputTokens, outputTokens, ms } = usage;
  await tx
    .insert(aiUsage)
    .values({ businessId, model, inputTokens, outputTokens, ms, costUsd: costUsd(usage), outcome });
}
