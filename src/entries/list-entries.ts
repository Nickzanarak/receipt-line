import { and, asc, count, desc, eq, gte, isNull, lte, not, or, type SQL, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { categories, files, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { type EntryView, toView } from "@/entries/entry";
import { inMonth, sumOf } from "@/entries/month";
import { parseTypedBaht, type Satang } from "@/lib/money";
import { addDays, type IsoDate } from "@/lib/thai-date";

/** "check" is everything a person should look at: a doubt, or no amount. */
export const STATUS_FILTERS = ["check", "unpaid", "saved"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export interface ListFilter {
  /** "2026-12", by the date on the bill. */
  month: string | "all";
  words: string;
  direction: Direction | null;
  categoryId: string | null;
  status: StatusFilter | null;
  most: number;
}

/** An entry, and whether there is a picture of it to show. */
export type ListedEntry = EntryView & { picture: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;
const MOST_NEW = 10;

const rows = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({ entry: transactions, category: categories.name, mediaType: files.mediaType })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(files, eq(files.id, transactions.fileId))
    .where(where);

const kept = (businessId: string) =>
  and(eq(transactions.businessId, businessId), isNull(transactions.deletedAt));

const SOON_DAYS = 7;

/** What is not paid and has to be within a week, or had to be already. The most urgent first. */
export async function dueSoon(tx: Tx, businessId: string, today: IsoDate, most: number): Promise<ListedEntry[]> {
  const isDue = and(eq(transactions.paid, false), lte(transactions.dueDate, addDays(today, SOON_DAYS)));
  const found = await rows(tx, and(kept(businessId), isDue))
    .orderBy(asc(transactions.dueDate), asc(transactions.createdAt), asc(transactions.id))
    .limit(most);
  return found.map(toListed);
}

/** The newest entries that fit, and the sums of all that do. */
export async function listEntries(
  tx: Tx,
  businessId: string,
  { month, words, direction, categoryId, status, most }: ListFilter,
): Promise<{ entries: ListedEntry[]; count: number; income: Satang; expense: Satang }> {
  const where = and(
    kept(businessId),
    month === "all" ? undefined : inMonth(month),
    words ? hasWords(words) : undefined,
    direction ? eq(transactions.direction, direction) : undefined,
    categoryId ? eq(transactions.categoryId, categoryId) : undefined,
    status ? OF_STATUS[status] : undefined,
  );
  const [sums] = await tx
    .select({ count: count(), income: sumOf("income"), expense: sumOf("expense") })
    .from(transactions)
    .where(where);
  const found = await rows(tx, where)
    .orderBy(desc(transactions.docDate), desc(transactions.createdAt), desc(transactions.id))
    .limit(most);
  return { entries: found.map(toListed), ...sums };
}

/** Any entries as a list shows them, with when they were deleted. */
export async function listedRows(tx: Tx, where: SQL | undefined, order: SQL[], most: number) {
  const found = await rows(tx, where)
    .orderBy(...order)
    .limit(most);
  return found.map((row) => ({ entry: toListed(row), deletedAt: row.entry.deletedAt }));
}

const toListed = (row: Parameters<typeof toView>[0] & { mediaType: string | null }): ListedEntry => ({
  ...toView(row),
  picture: row.mediaType?.startsWith("image/") ?? false,
});

/** Those added last, whatever the dates on their bills. */
export async function newestEntries(tx: Tx, businessId: string, most: number): Promise<ListedEntry[]> {
  const found = await rows(tx, kept(businessId))
    .orderBy(desc(transactions.createdAt), desc(transactions.id))
    .limit(most);
  return found.map(toListed);
}

const OF_STATUS: Record<StatusFilter, SQL> = {
  check: sql`${transactions.status} <> 'saved'`,
  unpaid: not(transactions.paid),
  saved: eq(transactions.status, "saved"),
};

/** Not with "like", in which % and _ stand for other letters. */
function hasWords(words: string): SQL | undefined {
  const { vendorName, description, docNumber, total } = transactions;
  const amount = parseTypedBaht(words);
  return or(
    ...[vendorName, description, docNumber].map(
      (text) => sql`strpos(lower(${text}), lower(${words})) > 0`,
    ),
    amount === null ? undefined : eq(total, amount),
  );
}

/** Newest first. */
export async function monthsWithEntries(
  tx: Tx,
  businessId: string,
): Promise<{ month: string; count: number }[]> {
  const month = sql<string>`to_char(${transactions.docDate}, 'YYYY-MM')`;
  return tx
    .select({ month, count: count() })
    .from(transactions)
    .where(kept(businessId))
    .groupBy(sql`1`)
    .orderBy(sql`1 desc`);
}

/**
 * What was added in the last 24 hours and is not in this month, because the
 * bill has another date. Its owner would look for it here.
 */
export async function newElsewhere(
  tx: Tx,
  businessId: string,
  month: string,
  now: Date = new Date(),
): Promise<EntryView[]> {
  const isNew = gte(transactions.createdAt, new Date(now.getTime() - DAY_MS));
  const found = await rows(tx, and(kept(businessId), isNew, sql`not (${inMonth(month)})`))
    .orderBy(desc(transactions.createdAt), desc(transactions.id))
    .limit(MOST_NEW);
  return found.map(toView);
}
