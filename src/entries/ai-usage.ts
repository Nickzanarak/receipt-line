import { costUsd } from "@/bill/pricing";
import type { Usage } from "@/bill/types";
import { aiUsage } from "@/db/schema";
import type { Tx } from "@/db/scope";

// What became of a call to the AI. Other outcomes are the reasons in FailReason.
/** A bill with an amount. The only outcome that counts toward the quota. */
export const SAVED = "saved";
export const INCOMPLETE = "incomplete";
export const DUPLICATE = "duplicate";
/** Typed text that became entries, and typed text that the AI did not understand either. */
export const NOTE = "note";
export const NOTE_UNCLEAR = "note_unclear";

/** Writes down what a call to the AI cost. Nothing when no call was paid for. */
export async function noteUsage(tx: Tx, businessId: string, usage: Usage | null, outcome: string) {
  if (!usage) return;
  const { model, inputTokens, outputTokens, ms } = usage;
  await tx
    .insert(aiUsage)
    .values({ businessId, model, inputTokens, outputTokens, ms, costUsd: costUsd(usage), outcome });
}
