import { and, count, eq, gte, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { auditLog, categories, monthlyEntries, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { type Category, categoriesOf, OTHER, pickCategory } from "@/entries/categories";
import type { Who } from "@/entries/entry";

export const MOST_CATEGORIES = 30;
export const MOST_LETTERS = 40;

export type CategoryProblem =
  | "name_missing"
  | "name_too_long"
  | "name_taken"
  | "too_many"
  /** Everything falls back to "อื่นๆ", so it stays as it is. */
  | "fixed"
  | "not_found";
export type CategoryResult = { ok: true } | { ok: false; why: CategoryProblem };

const no = (why: CategoryProblem): CategoryResult => ({ ok: false, why });
const tidy = (name: string) => name.replace(/\s+/g, " ").trim();

export async function addCategory(
  tx: Tx,
  { businessId }: Who,
  { direction, name: typed }: { direction: Direction; name: string },
): Promise<CategoryResult> {
  const all = await lockCategories(tx, businessId);
  const name = tidy(typed);
  const why = problemWith(name, all.filter((category) => category.direction === direction));
  if (why) return no(why);
  if (all.length >= MOST_CATEGORIES) return no("too_many");
  // It takes the place of "อื่นๆ", which moves on and stays the last.
  const [{ position }] = await tx
    .select({ position: categories.position })
    .from(categories)
    .where(eq(categories.id, pickCategory(all, direction, OTHER).id));
  await tx
    .update(categories)
    .set({ position: sql`${categories.position} + 1` })
    .where(
      and(
        eq(categories.businessId, businessId),
        eq(categories.direction, direction),
        gte(categories.position, position),
      ),
    );
  await tx.insert(categories).values({ businessId, direction, name, position });
  return { ok: true };
}

export async function renameCategory(tx: Tx, { businessId }: Who, id: string, typed: string): Promise<CategoryResult> {
  const all = await lockCategories(tx, businessId);
  const category = all.find((one) => one.id === id);
  if (!category) return no("not_found");
  if (category.name === OTHER) return no("fixed");
  const name = tidy(typed);
  const others = all.filter((one) => one.direction === category.direction && one.id !== id);
  const why = problemWith(name, others);
  if (why) return no(why);
  if (name !== category.name) await tx.update(categories).set({ name }).where(eq(categories.id, id));
  return { ok: true };
}

/** Its entries go to "อื่นๆ", those in the trash too. */
export async function removeCategory(tx: Tx, { userId, businessId }: Who, id: string): Promise<CategoryResult> {
  const all = await lockCategories(tx, businessId);
  const category = all.find((one) => one.id === id);
  if (!category) return no("not_found");
  if (category.name === OTHER) return no("fixed");
  const other = pickCategory(all, category.direction, OTHER);
  const moved = await tx
    .update(transactions)
    .set({ categoryId: other.id })
    .where(and(eq(transactions.businessId, businessId), eq(transactions.categoryId, id)))
    .returning({ id: transactions.id });
  await tx
    .update(monthlyEntries)
    .set({ categoryId: other.id })
    .where(and(eq(monthlyEntries.businessId, businessId), eq(monthlyEntries.categoryId, id)));
  await tx.delete(categories).where(eq(categories.id, id));
  await tx.insert(auditLog).values({
    businessId,
    userId,
    action: "remove_category",
    changes: { category: { from: category.name, to: other.name }, entries: { from: moved.length, to: 0 } },
  });
  return { ok: true };
}

export type CategoryInUse = Category & {
  /** Its entries, with those in the trash. */
  count: number;
  isFixed: boolean;
};

export async function categoriesInUse(tx: Tx, businessId: string): Promise<CategoryInUse[]> {
  const all = await categoriesOf(tx, businessId);
  const used = await tx
    .select({ id: transactions.categoryId, count: count() })
    .from(transactions)
    .where(eq(transactions.businessId, businessId))
    .groupBy(transactions.categoryId);
  return all.map((category) => ({
    ...category,
    count: used.find(({ id }) => id === category.id)?.count ?? 0,
    isFixed: category.name === OTHER,
  }));
}

function problemWith(name: string, others: Category[]): CategoryProblem | null {
  if (!name) return "name_missing";
  if (name.length > MOST_LETTERS) return "name_too_long";
  return others.some((other) => other.name.toLowerCase() === name.toLowerCase()) ? "name_taken" : null;
}

/** The categories, which nobody else can change before this is over. */
async function lockCategories(tx: Tx, businessId: string): Promise<Category[]> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`categories ${businessId}`}, 0))`);
  return categoriesOf(tx, businessId);
}
