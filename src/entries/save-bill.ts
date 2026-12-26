import { eq } from "drizzle-orm";
import type { CheckedBill } from "@/bill/check-bill";
import type { ReadContext } from "@/bill/types";
import { businesses, memberships, transactions, users } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { categoriesOf, namesOf, OTHER, pickCategory } from "@/entries/categories";
import { type EntryRow, entriesOfMessage, type EntryView, type Who } from "@/entries/entry";
import type { IsoDate } from "@/lib/thai-date";

/** What the bill reader has to know about a business to tell its money in from its money out. */
export async function readContextOf(tx: Tx, businessId: string, today: IsoDate): Promise<ReadContext> {
  const [business] = await tx
    .select({ name: businesses.name, taxId: businesses.taxId })
    .from(businesses)
    .where(eq(businesses.id, businessId));
  const people = await tx
    .select({ name: users.name })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.businessId, businessId));
  return {
    today,
    ownNames: [business.name, ...people.map(({ name }) => name)],
    ownTaxIds: business.taxId ? [business.taxId] : [],
    categories: namesOf(await categoriesOf(tx, businessId)),
  };
}

/** `kind` is null when nobody could read what it is. */
export type SavedBill = Omit<CheckedBill, "kind"> & { kind: CheckedBill["kind"] | null };

/** A bill that we keep although nobody could read it. The customer types the amount. */
export const unreadBill = (today: IsoDate): SavedBill => ({
  status: "incomplete",
  direction: "expense",
  kind: null,
  handwritten: false,
  docDate: today,
  vendorName: null,
  vendorTaxId: null,
  branch: null,
  docNumber: null,
  description: "บิลที่ยังอ่านไม่ได้",
  category: OTHER,
  subtotal: null,
  discount: null,
  vat: null,
  wht: null,
  total: null,
  currency: "THB",
  originalTotalText: null,
  slipRef: null,
  hasTaxInvoice: false,
  doubts: [{ field: "total", why: "missing" }],
});

/** Makes one entry of a bill. A second time, it gives the one from the first time. */
export async function saveBill(
  tx: Tx,
  { userId, businessId }: Who,
  source: { channel: EntryRow["sourceChannel"]; messageId: string; fileId: string },
  { category, description, ...bill }: SavedBill,
): Promise<EntryView> {
  const { id: categoryId } = pickCategory(await categoriesOf(tx, businessId), bill.direction, category);
  await tx
    .insert(transactions)
    .values({
      ...bill,
      businessId,
      categoryId,
      description: description || "บิล",
      // Counted once: when it is paid, or as the slip of the payment.
      paid: bill.kind !== "invoice",
      fileId: source.fileId,
      sourceChannel: source.channel,
      sourceMessageId: source.messageId,
      createdBy: userId,
    })
    .onConflictDoNothing({
      target: [
        transactions.businessId,
        transactions.sourceChannel,
        transactions.sourceMessageId,
        transactions.sourceItem,
      ],
    });
  const [entry] = await entriesOfMessage(tx, source, { withDeleted: true });
  return entry;
}
