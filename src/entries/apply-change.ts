import { type Doubt, highestVat, isClose, vatAgrees } from "@/bill/check-bill";
import type { EntryRow } from "@/entries/entry";

export type Changeable = Pick<
  EntryRow,
  | "status"
  | "direction"
  | "kind"
  | "docDate"
  | "vendorName"
  | "description"
  | "docNumber"
  | "subtotal"
  | "discount"
  | "vat"
  | "wht"
  | "total"
  | "currency"
  | "paid"
  | "doubts"
>;

/** What a customer can correct in the chat. The category is a name. */
export type Change = Partial<
  Pick<Changeable, "direction" | "docDate" | "vendorName" | "description" | "docNumber" | "paid"> & {
    total: number;
    category: string;
  }
>;

/** The entry after a correction. What the customer says is certain, so it is no longer in doubt. */
export function applyChange<T extends Changeable>(entry: T, change: Omit<Change, "category">): T {
  const settled = Object.keys(change);
  if (change.total !== undefined) settled.push("currency");
  let doubts = entry.doubts.filter(({ field }) => !settled.includes(field));
  const next = { ...entry, ...change };

  if (change.total !== undefined) {
    next.currency = "THB";
    const { subtotal, vatIsRight } = compare(next, change.total);
    next.subtotal = subtotal;
    // These two compared the VAT with the total from before.
    doubts = doubts.filter(({ why }) => why !== "sum_mismatch" && why !== "too_large");
    if (!vatIsRight && !doubts.some(({ field }) => field === "vat")) doubts.push({ field: "vat", why: "sum_mismatch" } satisfies Doubt);
  }
  const status = next.total === null ? "incomplete" : doubts.length > 0 ? "needs_review" : "saved";
  return { ...next, doubts, status };
}

/** Whether the other amounts of the bill still agree with this total. */
function compare({ subtotal, discount, vat, wht, kind }: Changeable, total: number) {
  const gross = total + (wht ?? 0);
  if (subtotal !== null && isClose(subtotal, gross - (vat ?? 0) + (discount ?? 0))) {
    return { subtotal, vatIsRight: true };
  }
  if (vat === null) return { subtotal: null, vatIsRight: true };
  const vatIsRight =
    kind === "tax_invoice" ? vatAgrees(gross, vat, false) : vat <= highestVat(gross + (discount ?? 0));
  // Without VAT the rest of the total is the subtotal, as when a bill is read.
  return { subtotal: vatIsRight ? gross - vat + (discount ?? 0) : null, vatIsRight };
}
