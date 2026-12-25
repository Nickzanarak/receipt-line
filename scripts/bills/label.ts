import type { CheckedBill } from "@/bill/check-bill";
import type { FailReason } from "@/bill/read-bill";

export type Group =
  | "shop_receipt"
  | "restaurant"
  | "tax_invoice"
  | "transfer_slip"
  | "handwritten"
  | "special";

/** The right answers for one bill. Null means the bill does not show it, or that we do not score it. */
export type Truth = Pick<
  CheckedBill,
  "total" | "docDate" | "direction" | "vendorName" | "vendorTaxId" | "docNumber" | "vat"
>;

export interface Label {
  file: string;
  /** Prompts are adjusted on "tune" only, so that "holdout" stays an honest test. */
  set: "tune" | "holdout";
  group: Group;
  expect: "bill" | FailReason;
  /** Our checks should warn about this bill even when it is read perfectly. */
  warns: boolean;
  truth: Truth | null;
}
