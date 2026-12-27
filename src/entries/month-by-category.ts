import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { categories, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { inMonth, isCounted } from "@/entries/month";
import type { Satang } from "@/lib/money";

export interface CategoryTotal {
  categoryId: string;
  name: string;
  direction: Direction;
  total: Satang;
  count: number;
}

/** Where the money of a month went and came from, largest first. Adds up to `monthTotals`. */
export async function monthByCategory(tx: Tx, businessId: string, month: string): Promise<CategoryTotal[]> {
  const count = sql`count(*)`.mapWith(Number);
  const total = sql`sum(${transactions.total}) * 100`.mapWith(Number);
  return tx
    .select({
      categoryId: categories.id,
      name: categories.name,
      direction: categories.direction,
      total,
      count,
    })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(eq(transactions.businessId, businessId), isNull(transactions.deletedAt), isCounted, inMonth(month)),
    )
    .groupBy(categories.id, categories.name, categories.direction)
    .orderBy(desc(total), categories.name);
}
