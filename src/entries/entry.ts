import { and, asc, eq, gte, isNull, lte, not, sql } from "drizzle-orm";
import type { Actor } from "@/auth/actor";
import { categories, files, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { KEEP_DAYS } from "@/entries/allowance";
import type { IsoDate } from "@/lib/thai-date";

export type EntryRow = typeof transactions.$inferSelect;
export type EntryValues = typeof transactions.$inferInsert;
/** The person an entry is made or changed for. */
export type Who = Pick<Actor, "userId" | "businessId">;

/** What a card shows of an entry. */
export type EntryView = Pick<
  EntryRow,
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
  | "dueDate"
  | "doubts"
> & { category: string; deleted: boolean };

/** Entries with the name of their category, still to be narrowed down. */
const views = (tx: Tx) =>
  tx
    .select({ entry: transactions, category: categories.name })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId));

export function toView({ entry, category }: { entry: EntryRow; category: string }): EntryView {
  const { id, status, direction, kind, docDate, vendorName, description, docNumber } = entry;
  const { total, vat, currency, originalTotalText, paid, dueDate, doubts, deletedAt } = entry;
  const printed = { docDate, vendorName, description, docNumber, total, vat, currency, originalTotalText };
  return { id, status, direction, kind, ...printed, paid, dueDate, doubts, category, deleted: deletedAt !== null };
}

/** Its time in the trash is over. Our timer deletes it for good in the next night, and until then it is hidden. */
export const isExpired = sql`coalesce(${transactions.deletedAt} <= now() - make_interval(days => ${KEEP_DAYS}), false)`;
const thisOne = (id: string) => and(eq(transactions.id, id), not(isExpired));

/** Null when it does not exist, was deleted for good, or is not theirs. */
export async function getEntry(tx: Tx, id: string): Promise<EntryView | null> {
  const [row] = await views(tx).where(thisOne(id));
  return row ? toView(row) : null;
}

/** All that the page of an entry shows. */
export type FullEntry = EntryView &
  Pick<
    EntryRow,
    | "vendorTaxId"
    | "branch"
    | "subtotal"
    | "discount"
    | "wht"
    | "hasTaxInvoice"
    | "createdAt"
    | "updatedAt"
    | "deletedAt"
  > & { file: { id: string; mediaType: string } | null };

const fullViews = (tx: Tx) =>
  tx
    .select({
      entry: transactions,
      category: categories.name,
      file: { id: files.id, mediaType: files.mediaType },
    })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(files, eq(files.id, transactions.fileId));

function toFull(row: Parameters<typeof toView>[0] & Pick<FullEntry, "file">): FullEntry {
  const { vendorTaxId, branch, subtotal, discount, wht, hasTaxInvoice } = row.entry;
  const { createdAt, updatedAt, deletedAt } = row.entry;
  const more = { vendorTaxId, branch, subtotal, discount, wht, hasTaxInvoice, createdAt, updatedAt, deletedAt };
  return { ...toView(row), ...more, file: row.file };
}

/** Null when it does not exist, was deleted for good, or is not theirs. */
export async function getFullEntry(tx: Tx, id: string): Promise<FullEntry | null> {
  const [row] = await fullViews(tx).where(thisOne(id));
  return row ? toFull(row) : null;
}

/** Both days are included. */
export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}
const between = (businessId: string, { from, to }: DateRange) =>
  and(
    eq(transactions.businessId, businessId),
    isNull(transactions.deletedAt),
    gte(transactions.docDate, from),
    lte(transactions.docDate, to),
  );

/** By the dates on the bills, the oldest first, without the trash. */
export async function entriesBetween(
  tx: Tx,
  businessId: string,
  range: DateRange,
  most: number,
): Promise<FullEntry[]> {
  const rows = await fullViews(tx)
    .where(between(businessId, range))
    .orderBy(asc(transactions.docDate), asc(transactions.createdAt), asc(transactions.id))
    .limit(most);
  return rows.map(toFull);
}

/** All that is not deleted for good, the oldest first, with the trash at the end. */
export async function allEntries(tx: Tx, businessId: string): Promise<FullEntry[]> {
  const rows = await fullViews(tx)
    .where(and(eq(transactions.businessId, businessId), not(isExpired)))
    .orderBy(sql`${transactions.deletedAt} is not null`, asc(transactions.docDate), asc(transactions.createdAt), asc(transactions.id));
  return rows.map(toFull);
}

export const countBetween = (tx: Tx, businessId: string, range: DateRange): Promise<number> =>
  tx.$count(transactions, between(businessId, range));

/** Where the file of an entry is stored. Null when it has none, or is not theirs. */
export async function fileOf(tx: Tx, entryId: string): Promise<{ path: string; mediaType: string } | null> {
  const [file] = await tx
    .select({ path: files.storagePath, mediaType: files.mediaType })
    .from(transactions)
    .innerJoin(files, eq(files.id, transactions.fileId))
    .where(thisOne(entryId));
  return file ?? null;
}

/** What was made out of one chat message, in the order in which it was written. */
export async function entriesOfMessage(
  tx: Tx,
  message: { channel: EntryRow["sourceChannel"]; messageId: string },
  options: { withDeleted: boolean },
): Promise<EntryView[]> {
  const rows = await views(tx)
    .where(
      and(
        eq(transactions.sourceChannel, message.channel),
        eq(transactions.sourceMessageId, message.messageId),
        options.withDeleted ? undefined : isNull(transactions.deletedAt),
      ),
    )
    .orderBy(asc(transactions.sourceItem));
  return rows.map(toView);
}
