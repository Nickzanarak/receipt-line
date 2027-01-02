import type { Tx } from "@/db/scope";
import { type MonthTotals, monthTotals } from "@/entries/month";
import { monthByCategory } from "@/entries/month-by-category";
import type { Satang } from "@/lib/money";
import { addMonths } from "@/lib/thai-date";

export interface MonthClose {
  month: string;
  totals: MonthTotals;
  /** The month before, or null when nothing was noted down in it. */
  before: MonthTotals | null;
  /** What cost much more than usual, the largest difference first. */
  unusual: { name: string; total: Satang; usual: Satang }[];
}

/** So many months say what is usual. */
const MONTHS_BACK = 3;
const MUCH_MORE = 1.5;
/** A coffee more is nothing to talk about, even when it doubles. */
const AT_LEAST: Satang = 50_000;
const MOST_UNUSUAL = 2;

/** What there is to say about a month that is over. Null when nothing is in it. */
export async function closeOfMonth(tx: Tx, businessId: string, month: string): Promise<MonthClose | null> {
  const totals = await monthTotals(tx, businessId, month);
  if (isEmpty(totals)) return null;
  const earlier: { totals: MonthTotals; costs: Map<string, Satang> }[] = [];
  for (let back = 1; back <= MONTHS_BACK; back++) {
    const other = addMonths(month, -back);
    earlier.push({ totals: await monthTotals(tx, businessId, other), costs: costsOf(await monthByCategory(tx, businessId, other)) });
  }
  // A month in which they did not use this says nothing about what is usual.
  const known = earlier.filter((one) => one.totals.count > 0);
  const unusual = [...costsOf(await monthByCategory(tx, businessId, month))]
    .map(([name, total]) => ({
      name,
      total,
      usual: Math.round(known.reduce((sum, { costs }) => sum + (costs.get(name) ?? 0), 0) / (known.length || 1)),
    }))
    // Without anything to compare it with, it is new and not unusual.
    .filter(({ total, usual }) => usual > 0 && total >= usual * MUCH_MORE && total - usual >= AT_LEAST)
    .sort((a, b) => b.total - b.usual - (a.total - a.usual))
    .slice(0, MOST_UNUSUAL);
  const [{ totals: before }] = earlier;
  return { month, totals, before: before.count > 0 ? before : null, unusual };
}

const isEmpty = ({ count, toCheck, unpaid }: MonthTotals) => count + toCheck + unpaid === 0;

const costsOf = (parts: Awaited<ReturnType<typeof monthByCategory>>) =>
  new Map(parts.filter(({ direction }) => direction === "expense").map(({ name, total }) => [name, total]));
