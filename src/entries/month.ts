import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import type { Satang } from "@/lib/money";
import { addMonths } from "@/lib/thai-date";

export interface MonthTotals {
  income: Satang;
  expense: Satang;
  net: Satang;
  /** Entries that are in these sums. */
  count: number;
  /** Entries with a doubt or without an amount. */
  toCheck: number;
  /** Invoices nobody has paid yet. They are in none of the sums. */
  unpaid: number;
}

const { paid, total, status, direction } = transactions;
/** An invoice nobody has paid, or a bill without an amount, is in no sum. */
export const isCounted = sql`${paid} and ${total} is not null`;

/** The same for an entry that has been read. */
export const counts = (entry: { paid: boolean; total: Satang | null }) => entry.paid && entry.total !== null;

/** The database adds exact decimals. In satang they are whole numbers. */
export const sumOf = (which: Direction) =>
  sql`coalesce(sum(${total}) filter (where ${isCounted} and ${direction} = ${which}), 0) * 100`.mapWith(Number);

/** Whether the date on the bill is in this month, "2026-12". */
export const inMonth = (month: string) =>
  and(gte(transactions.docDate, `${month}-01`), lt(transactions.docDate, `${addMonths(month, 1)}-01`));

/** Adds up a month, "2026-12", by the dates on the bills. Leaves out the trash. */
export async function monthTotals(tx: Tx, businessId: string, month: string): Promise<MonthTotals> {
  const countOf = (condition: ReturnType<typeof sql>) =>
    sql`count(*) filter (where ${condition})`.mapWith(Number);

  const [row] = await tx
    .select({
      income: sumOf("income"),
      expense: sumOf("expense"),
      count: countOf(isCounted),
      toCheck: countOf(sql`${status} <> 'saved'`),
      unpaid: countOf(sql`not ${paid}`),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.businessId, businessId),
        isNull(transactions.deletedAt),
        inMonth(month),
      ),
    );
  return { ...row, net: row.income - row.expense };
}
