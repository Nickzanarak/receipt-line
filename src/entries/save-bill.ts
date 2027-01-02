import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { CheckedBill } from "@/bill/check-bill";
import type { ReadContext } from "@/bill/types";
import { businesses, files, memberships, transactions, users } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { categoriesOf, namesOf, OTHER, pickCategory } from "@/entries/categories";
import { type EntryRow, entriesOfMessage, type EntryValues, type EntryView, getEntry, type Who } from "@/entries/entry";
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

/** The chat message a bill came with, and the file in it. */
export interface BillSource {
  channel: EntryRow["sourceChannel"];
  messageId: string;
  fileId: string;
  sha256: string;
}
export interface Saved {
  entry: EntryView;
  /** The entry of the same bill from before. Then `entry` waits in the trash. */
  duplicateOf: EntryView | null;
}

/**
 * Makes one entry of a bill. A second time, it gives the one from the first time.
 * When the bill is saved already, the new entry goes to the trash, from where
 * the person can take it out.
 */
export async function saveBill(
  tx: Tx,
  who: Who,
  source: BillSource,
  { category, description, ...bill }: SavedBill,
): Promise<Saved> {
  const { id: categoryId } = pickCategory(await categoriesOf(tx, who.businessId), bill.direction, category);
  // Counted once: when it is paid, or as the slip of the payment.
  const paid = bill.kind !== "invoice";
  return insert(tx, who, source, { ...bill, categoryId, paid, description: description || "บิล" });
}

/** The same file again needs no second reading: null when there is no entry of it yet. */
export async function saveSameFile(tx: Tx, who: Who, source: BillSource): Promise<Saved | null> {
  const first = await findDuplicate(tx, who, source, null);
  if (!first) return null;
  const [values] = await tx.select().from(transactions).where(eq(transactions.id, first));
  // Undefined leaves these to the database, as for any new entry.
  return insert(tx, who, source, { ...values, id: undefined, createdAt: undefined, updatedAt: undefined, reminded: undefined });
}

/** What an attempt before this one made of the message. */
export async function savedBefore(tx: Tx, who: Who, source: BillSource): Promise<Saved | null> {
  const [entry] = await entriesOfMessage(tx, source, { withDeleted: true });
  if (!entry) return null;
  const [{ slipRef }] = await tx
    .select({ slipRef: transactions.slipRef })
    .from(transactions)
    .where(eq(transactions.id, entry.id));
  const first = entry.deleted ? await findDuplicate(tx, who, source, slipRef) : null;
  return { entry, duplicateOf: first ? await getEntry(tx, first) : null };
}

type BillValues = Omit<
  EntryValues,
  "businessId" | "fileId" | "sourceChannel" | "sourceMessageId" | "createdBy" | "deletedAt"
>;

async function insert(tx: Tx, who: Who, source: BillSource, values: BillValues): Promise<Saved> {
  const { userId, businessId } = who;
  // Two photos of one bill that come at the same moment must see each other.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${businessId}, 0))`);
  const first = await findDuplicate(tx, who, source, values.slipRef ?? null);
  await tx
    .insert(transactions)
    .values({
      ...values,
      businessId,
      fileId: source.fileId,
      sourceChannel: source.channel,
      sourceMessageId: source.messageId,
      sourceItem: 0,
      createdBy: userId,
      deletedAt: first ? new Date() : null,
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
  return { entry, duplicateOf: first ? await getEntry(tx, first) : null };
}

/** An entry without an amount does not count: sending its bill again is how to repair it. */
async function findDuplicate(
  tx: Tx,
  { businessId }: Who,
  { messageId, sha256 }: BillSource,
  slipRef: string | null,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .leftJoin(files, eq(files.id, transactions.fileId))
    .where(
      and(
        eq(transactions.businessId, businessId),
        ne(transactions.sourceMessageId, messageId),
        ne(transactions.status, "incomplete"),
        isNull(transactions.deletedAt),
        or(eq(files.sha256, sha256), slipRef ? eq(transactions.slipRef, slipRef) : undefined),
      ),
    )
    .orderBy(asc(transactions.createdAt))
    .limit(1);
  return row?.id ?? null;
}
