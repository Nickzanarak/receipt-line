import { checkBill, type CheckedBill } from "@/bill/check-bill";
import { FileRejected, prepareFile, type RejectReason } from "@/bill/prepare-file";
import { BillReadError, type BillReader, type ReadContext, type Usage } from "@/bill/types";

export type FailReason = RejectReason | "not_financial" | "multiple_documents" | "ai_unavailable";

export type ReadResult =
  | { ok: true; bill: CheckedBill; usage: Usage }
  | {
      ok: false;
      reason: FailReason;
      /** Tokens already paid for, or null when the AI was not called. */
      usage: Usage | null;
      /** Why the AI failed, for our log. Holds nothing from the bill. */
      detail: string | null;
    };

/** Reads one uploaded bill from start to finish: file, AI, then our own checks. */
export async function readBill(
  bytes: Uint8Array,
  ctx: ReadContext,
  reader: BillReader,
): Promise<ReadResult> {
  try {
    const file = await prepareFile(bytes);
    const { raw, usage } = await reader.read(file, ctx);
    if (!raw.isFinancial) return failed("not_financial", usage);
    if (raw.documentCount > 1) return failed("multiple_documents", usage);
    return { ok: true, bill: checkBill(raw, ctx), usage };
  } catch (error) {
    if (error instanceof FileRejected) return failed(error.reason, null);
    if (error instanceof BillReadError) {
      const reason = error.code === "unsupported_file" ? "unsupported_type" : "ai_unavailable";
      return failed(reason, error.usage, error.message);
    }
    throw error;
  }
}

function failed(reason: FailReason, usage: Usage | null, detail: string | null = null): ReadResult {
  return { ok: false, reason, usage, detail };
}
