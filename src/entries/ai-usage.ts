import { costUsd } from "@/bill/pricing";
import type { Usage } from "@/bill/types";
import { aiUsage } from "@/db/schema";
import type { Tx } from "@/db/scope";

// What became of a call to the AI. Other outcomes are the reasons in FailReason.
/** A bill with an amount. The only outcome that counts toward the quota. */
export const SAVED = "saved";
export const INCOMPLETE = "incomplete";
export const DUPLICATE = "duplicate";
/** We asked, and the AI was out of order. Not the fault of the person. */
export const AI_UNAVAILABLE = "ai_unavailable";
/** The AI answered, and the bill could not be saved. */
export const NOT_SAVED = "not_saved";
/** Typed text that became entries, and typed text that the AI did not understand either. */
export const NOTE = "note";
export const NOTE_UNCLEAR = "note_unclear";

/**
 * Writes down what a call to the AI cost. Nothing when no call was paid for,
 * except when the AI cannot be reached at all: the owner has to see that.
 */
export async function noteUsage(tx: Tx, businessId: string, usage: Usage | null, outcome: string) {
  if (!usage && outcome !== AI_UNAVAILABLE) return;
  const { model, inputTokens, outputTokens, ms } = usage ?? { model: "none", inputTokens: 0, outputTokens: 0, ms: 0 };
  await tx
    .insert(aiUsage)
    .values({ businessId, model, inputTokens, outputTokens, ms, costUsd: usage ? costUsd(usage) : 0, outcome });
}
