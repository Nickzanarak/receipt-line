import { asc, eq } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { categories } from "@/db/schema";
import type { Tx } from "@/db/scope";

/** Where everything goes that fits nowhere else. */
export const OTHER = "อื่นๆ";

export interface Category {
  id: string;
  direction: Direction;
  name: string;
}

export const categoriesOf = (tx: Tx, businessId: string): Promise<Category[]> =>
  tx
    .select({ id: categories.id, direction: categories.direction, name: categories.name })
    .from(categories)
    .where(eq(categories.businessId, businessId))
    .orderBy(asc(categories.position));

/** The category of this name, else the one for everything else. */
export function pickCategory(all: Category[], direction: Direction, name: string): Category {
  const ours = all.filter((category) => category.direction === direction);
  const found = ours.find((c) => c.name === name) ?? ours.find((c) => c.name === OTHER) ?? ours.at(-1);
  if (!found) throw new Error("This business has no categories");
  return found;
}

/** What a person means by these words: the name itself, or the only one that contains them. */
export function findCategory(all: Category[], direction: Direction, words: string): Category | null {
  const ours = all.filter((category) => category.direction === direction);
  const exact = ours.find(({ name }) => name === words);
  const similar = words.length > 1 ? ours.filter(({ name }) => name.includes(words)) : [];
  return exact ?? (similar.length === 1 ? similar[0] : null);
}

export const namesOf = (all: Category[]) => ({
  expense: all.filter((c) => c.direction === "expense").map((c) => c.name),
  income: all.filter((c) => c.direction === "income").map((c) => c.name),
});
