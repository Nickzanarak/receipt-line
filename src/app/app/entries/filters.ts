import { z } from "zod";
import { type ListFilter, STATUS_FILTERS } from "@/entries/list-entries";
import type { IsoDate } from "@/lib/thai-date";

// What is shown lives in the address, so that a list can be kept, sent and
// gone back to. Anybody can change an address: what makes no sense is ignored.

/** Entries on a page, and how many more each "show more" adds. */
export const STEP = 50;
export const MOST = 1000;
const MOST_LETTERS = 100;

const month = z.union([z.literal("all"), z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/)]);
const most = z.string().regex(/^\d{2,4}$/).transform(Number).pipe(z.number().min(STEP).max(MOST).multipleOf(STEP));

export function readFilter(
  params: Record<string, string | string[] | undefined>,
  today: IsoDate,
): ListFilter {
  const read = <T>(name: string, schema: z.ZodType<T>): T | null =>
    schema.safeParse(params[name]).data ?? null;
  return {
    month: read("month", month) ?? today.slice(0, 7),
    words: read("q", z.string())?.trim().slice(0, MOST_LETTERS) ?? "",
    direction: read("in", z.enum(["income", "expense"])),
    categoryId: read("cat", z.uuid()),
    status: read("status", z.enum(STATUS_FILTERS)),
    most: read("n", most) ?? STEP,
  };
}

/** The list somebody came from, as the part of its address after the question mark. */
export const readBack = (back: string, today: IsoDate): ListFilter =>
  readFilter(Object.fromEntries(new URLSearchParams(back)), today);

/** The address of the same list with something else chosen. */
export function filterLink(filter: ListFilter, change: Partial<ListFilter>): string {
  const isOther = Object.keys(change).length > 0;
  const next = { ...filter, ...(isOther ? { most: STEP } : {}), ...change };
  // A category belongs to either income or expenses.
  if ("direction" in change && !("categoryId" in change)) next.categoryId = null;
  const params = new URLSearchParams({ month: next.month });
  if (next.words) params.set("q", next.words);
  if (next.direction) params.set("in", next.direction);
  if (next.categoryId) params.set("cat", next.categoryId);
  if (next.status) params.set("status", next.status);
  if (next.most !== STEP) params.set("n", String(next.most));
  return `/app/entries?${params}`;
}
