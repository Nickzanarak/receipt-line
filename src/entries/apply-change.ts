import { type Doubt, highestVat, isClose, vatAgrees } from "@/bill/check-bill";
import type { EntryRow } from "@/entries/entry";
import type { Satang } from "@/lib/money";

export type Changeable = Pick<
  EntryRow,
  | "status"
  | "direction"
  | "kind"
  | "docDate"
  | "vendorName"
  | "vendorTaxId"
  | "branch"
  | "description"
  | "docNumber"
  | "subtotal"
  | "discount"
  | "vat"
  | "wht"
  | "total"
  | "currency"
  | "paid"
  | "dueDate"
  | "doubts"
>;

const OTHER_AMOUNTS = ["subtotal", "discount", "vat", "wht"] as const;

/** What a customer can correct. The category is a name. */
export type Change = Partial<
  Pick<
    Changeable,
    | "direction"
    | "docDate"
    | "vendorName"
    | "vendorTaxId"
    | "branch"
    | "description"
    | "docNumber"
    | "paid"
    | "dueDate"
    | (typeof OTHER_AMOUNTS)[number]
  > & {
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

  if (change.total !== undefined) next.currency = "THB";
  const hasOthers = OTHER_AMOUNTS.some((name) => change[name] !== undefined);
  if (next.total !== null && (change.total !== undefined || hasOthers)) {
    const compared = compare(next, next.total);
    // Whoever gives the other amounts too does not want one of them worked out.
    if (!hasOthers) next.subtotal = compared.subtotal;
    const vatIsRight = hasOthers && next.subtotal !== null ? gapOf(next) === 0 : compared.vatIsRight;
    const isVatPossible = next.vat === null || next.vat <= highestVat(next.total + (next.wht ?? 0) + (next.discount ?? 0));
    // These two compared the amounts from before.
    doubts = doubts.filter(({ why }) => why !== "sum_mismatch" && !(why === "too_large" && isVatPossible));
    if (!vatIsRight && !doubts.some(({ field }) => field === "vat")) doubts.push({ field: "vat", why: "sum_mismatch" } satisfies Doubt);
  }
  const status = next.total === null ? "incomplete" : doubts.length > 0 ? "needs_review" : "saved";
  return { ...next, doubts, status };
}

/** How far the other amounts are from the total. 0 when that is only rounding, or not known. */
export function gapOf({
  subtotal,
  discount,
  vat,
  wht,
  total,
}: Pick<Changeable, "total" | (typeof OTHER_AMOUNTS)[number]>): Satang {
  if (subtotal === null || total === null) return 0;
  const sum = subtotal - (discount ?? 0) + (vat ?? 0) - (wht ?? 0);
  return isClose(sum, total) ? 0 : sum - total;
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
