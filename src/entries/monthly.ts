import { and, asc, eq, lte, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { categories, monthlyEntries, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { categoriesOf, pickCategory } from "@/entries/categories";
import { entriesOfMessage, type EntryView, type Who } from "@/entries/entry";
import type { Satang } from "@/lib/money";
import { addDays, addMonths, dayOfMonth, type IsoDate, nextDay } from "@/lib/thai-date";

// What has to be paid every month. Each time it becomes an ordinary entry that is
// not paid yet, so reminders, the list and the sums need to know nothing about it.

/** So that it can be seen, and paid, before its day. */
export const DAYS_AHEAD = 3;
export const MOST_MONTHLY = 50;
/** After a long break, no more than a year at once. */
const MOST_AT_ONCE = 12;

export interface Monthly {
  id: string;
  direction: Direction;
  description: string;
  category: string;
  total: Satang;
  day: number;
  nextDate: IsoDate;
  paused: boolean;
}

/** As somebody gives it. The category is a name from the list. */
export type NewMonthly = Pick<Monthly, "direction" | "description" | "category" | "total" | "day">;

const views = (tx: Tx) =>
  tx
    .select({
      id: monthlyEntries.id,
      direction: monthlyEntries.direction,
      description: monthlyEntries.description,
      category: categories.name,
      total: monthlyEntries.total,
      day: monthlyEntries.day,
      nextDate: monthlyEntries.nextDate,
      paused: monthlyEntries.paused,
    })
    .from(monthlyEntries)
    .innerJoin(categories, eq(categories.id, monthlyEntries.categoryId));

/** By the day of the month. */
export const monthlyOf = (tx: Tx, businessId: string): Promise<Monthly[]> =>
  views(tx).where(eq(monthlyEntries.businessId, businessId)).orderBy(asc(monthlyEntries.day), asc(monthlyEntries.createdAt));

export type Added =
  | { ok: true; monthly: Monthly; /** Those whose day is so near that they are made now. */ made: EntryView[] }
  | { ok: false; why: "too_many" };

/** A second time, it gives the one from the first time. */
export async function addMonthly(tx: Tx, who: Who, sourceMessageId: string, wanted: NewMonthly, today: IsoDate): Promise<Added> {
  const { userId, businessId } = who;
  await lockMonthly(tx, businessId);
  const mine = and(eq(monthlyEntries.businessId, businessId), eq(monthlyEntries.sourceMessageId, sourceMessageId));
  if ((await tx.$count(monthlyEntries, mine)) === 0) {
    if ((await tx.$count(monthlyEntries, eq(monthlyEntries.businessId, businessId))) >= MOST_MONTHLY) return { ok: false, why: "too_many" };
    const { category, ...values } = wanted;
    const { id: categoryId } = pickCategory(await categoriesOf(tx, businessId), wanted.direction, category);
    const nextDate = nextDay(wanted.day, today);
    await tx.insert(monthlyEntries).values({ ...values, businessId, categoryId, nextDate, sourceMessageId, createdBy: userId });
  }
  const made = await makeMonthly(tx, businessId, today);
  const [monthly] = await views(tx).where(mine);
  return { ok: true, monthly, made: made.filter(({ monthlyId }) => monthlyId === monthly.id).map(({ entry }) => entry) };
}

/** Changes those to come. What is an entry already stays as it is. Null when it is gone. */
export async function changeMonthly(
  tx: Tx,
  { businessId }: Who,
  id: string,
  { category, ...wanted }: NewMonthly,
  today: IsoDate,
): Promise<Monthly | null> {
  const before = await lockOne(tx, businessId, id);
  if (!before) return null;
  const { id: categoryId } = pickCategory(await categoriesOf(tx, businessId), wanted.direction, category);
  const nextDate = wanted.day === before.day ? before.nextDate : await nextFree(tx, before, wanted.day, today);
  await tx.update(monthlyEntries).set({ ...wanted, categoryId, nextDate }).where(eq(monthlyEntries.id, id));
  await makeMonthly(tx, businessId, today);
  return one(tx, id);
}

/** What fell into a pause is not made up for. */
export async function pauseMonthly(tx: Tx, { businessId }: Who, id: string, paused: boolean, today: IsoDate): Promise<Monthly | null> {
  const before = await lockOne(tx, businessId, id);
  if (!before) return null;
  const nextDate = !paused && before.nextDate < today ? nextDay(before.day, today) : before.nextDate;
  await tx.update(monthlyEntries).set({ paused, nextDate }).where(eq(monthlyEntries.id, id));
  if (!paused) await makeMonthly(tx, businessId, today);
  return one(tx, id);
}

/** Ends it. Its entries stay. Gives its name, or null when it is gone already. */
export async function endMonthly(tx: Tx, { businessId }: Who, id: string): Promise<string | null> {
  const [gone] = await tx
    .delete(monthlyEntries)
    .where(and(eq(monthlyEntries.businessId, businessId), eq(monthlyEntries.id, id)))
    .returning({ description: monthlyEntries.description });
  return gone?.description ?? null;
}

/** Makes entries of all whose day is near. Each day is made once, also when its entry was deleted since. */
export async function makeMonthly(tx: Tx, businessId: string, today: IsoDate): Promise<{ monthlyId: string; entry: EntryView }[]> {
  const until = addDays(today, DAYS_AHEAD);
  const due = await tx
    .select()
    .from(monthlyEntries)
    .where(and(eq(monthlyEntries.businessId, businessId), sql`not ${monthlyEntries.paused}`, lte(monthlyEntries.nextDate, until)))
    .orderBy(asc(monthlyEntries.nextDate))
    .for("update");
  const made: { monthlyId: string; entry: EntryView }[] = [];
  for (const { id, direction, description, categoryId, total, day, createdBy, ...monthly } of due) {
    let { nextDate } = monthly;
    for (let i = 0; i < MOST_AT_ONCE && nextDate <= until; i++) {
      const source = { channel: "web", messageId: sourceOf(id, nextDate) } as const;
      const [added] = await tx
        .insert(transactions)
        .values({
          businessId,
          status: "saved",
          direction,
          docDate: nextDate,
          description,
          categoryId,
          total,
          paid: false,
          dueDate: nextDate,
          sourceChannel: source.channel,
          sourceMessageId: source.messageId,
          createdBy,
        })
        .onConflictDoNothing()
        .returning({ id: transactions.id });
      if (added) made.push(...(await entriesOfMessage(tx, source, { withDeleted: false })).map((entry) => ({ monthlyId: id, entry })));
      nextDate = dayOfMonth(addMonths(nextDate.slice(0, 7), 1), day);
    }
    await tx.update(monthlyEntries).set({ nextDate }).where(eq(monthlyEntries.id, id));
  }
  return made;
}

/** One for each month, whatever its day was when it was made. */
const sourceOf = (id: string, date: IsoDate) => `monthly:${id}:${date.slice(0, 7)}`;

/** The next one after the day was changed, but not in a month that has its entry already. */
async function nextFree(tx: Tx, { id, businessId, nextDate }: typeof monthlyEntries.$inferSelect, day: number, today: IsoDate): Promise<IsoDate> {
  const next = nextDay(day, today);
  const isMade = await tx.$count(
    transactions,
    and(eq(transactions.businessId, businessId), eq(transactions.sourceMessageId, sourceOf(id, next))),
  );
  return isMade > 0 ? dayOfMonth(nextDate.slice(0, 7), day) : next;
}

const one = async (tx: Tx, id: string): Promise<Monthly> => (await views(tx).where(eq(monthlyEntries.id, id)))[0];

async function lockOne(tx: Tx, businessId: string, id: string) {
  const [row] = await tx
    .select()
    .from(monthlyEntries)
    .where(and(eq(monthlyEntries.businessId, businessId), eq(monthlyEntries.id, id)))
    .for("update");
  return row ?? null;
}

const lockMonthly = (tx: Tx, businessId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`monthly ${businessId}`}, 0))`);
