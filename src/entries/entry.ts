import { and, asc, eq, isNull, not, sql } from "drizzle-orm";
import type { Actor } from "@/auth/actor";
import { categories, files, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";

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
  const { total, vat, currency, originalTotalText, paid, doubts, deletedAt } = entry;
  const printed = { docDate, vendorName, description, docNumber, total, vat, currency, originalTotalText };
  return { id, status, direction, kind, ...printed, paid, doubts, category, deleted: deletedAt !== null };
}

/** How long an entry stays in the trash. */
export const KEEP_DAYS = 30;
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

/** Null when it does not exist, was deleted for good, or is not theirs. */
export async function getFullEntry(tx: Tx, id: string): Promise<FullEntry | null> {
  const [row] = await tx
    .select({
      entry: transactions,
      category: categories.name,
      file: { id: files.id, mediaType: files.mediaType },
    })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(files, eq(files.id, transactions.fileId))
    .where(thisOne(id));
  if (!row) return null;
  const { vendorTaxId, branch, subtotal, discount, wht, hasTaxInvoice } = row.entry;
  const { createdAt, updatedAt, deletedAt } = row.entry;
  const more = { vendorTaxId, branch, subtotal, discount, wht, hasTaxInvoice, createdAt, updatedAt, deletedAt };
  return { ...toView(row), ...more, file: row.file };
}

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
