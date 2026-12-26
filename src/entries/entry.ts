import type { Doubt } from "@/bill/check-bill";
import type { transactions } from "@/db/schema";

type Row = typeof transactions.$inferSelect;

/** What a card shows of an entry. */
export type EntryView = Pick<
  Row,
  | "id"
  | "status"
  | "direction"
  | "kind"
  | "docDate"
  | "vendorName"
  | "description"
  | "docNumber"
  | "total"
  | "vat"
  | "currency"
  | "originalTotalText"
  | "paid"
> & { category: string; doubts: Doubt[]; deleted: boolean };
