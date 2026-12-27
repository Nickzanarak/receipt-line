import type { DateRange } from "@/entries/entry";
import { addDays, addMonths, type IsoDate } from "@/lib/thai-date";

/** More would take too long to put together, and to open on a phone. */
export const MOST_ENTRIES = 10_000;

export const monthRange = (month: string): DateRange => ({ from: `${month}-01`, to: addDays(`${addMonths(month, 1)}-01`, -1) });

/** What can be chosen without typing dates. */
export const RANGES = {
  "this-month": (today: IsoDate) => monthRange(today.slice(0, 7)),
  "last-month": (today: IsoDate) => monthRange(addMonths(today.slice(0, 7), -1)),
  "this-year": (today: IsoDate) => ({ from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }),
};
