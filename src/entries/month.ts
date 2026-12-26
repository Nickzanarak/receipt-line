import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import type { Satang } from "@/lib/money";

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

/** Adds up a month, "2026-12", by the dates on the bills. Leaves out the trash. */
export async function monthTotals(tx: Tx, businessId: string, month: string): Promise<MonthTotals> {
  const start = `${month}-01`;
  const [year, number] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
  const { paid, total, status, direction } = transactions;
  const counts = sql`${paid} and ${total} is not null`;
  // The database adds exact decimals. In satang they are whole numbers.
  const sum = (which: "income" | "expense") =>
    sql`coalesce(sum(${total}) filter (where ${counts} and ${direction} = ${which}), 0) * 100`.mapWith(Number);
  const countOf = (condition: ReturnType<typeof sql>) =>
    sql`count(*) filter (where ${condition})`.mapWith(Number);

  const [row] = await tx
    .select({
      income: sum("income"),
      expense: sum("expense"),
      count: countOf(counts),
      toCheck: countOf(sql`${status} <> 'saved'`),
      unpaid: countOf(sql`not ${paid}`),
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.businessId, businessId),
        isNull(transactions.deletedAt),
        gte(transactions.docDate, start),
        lt(transactions.docDate, end),
      ),
    );
  return { ...row, net: row.income - row.expense };
}
