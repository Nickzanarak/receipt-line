import { describe, expect, test } from "vitest";
import { filterLink, readFilter } from "@/app/app/entries/filters";
import type { ListFilter } from "@/entries/list-entries";

const TODAY = "2026-12-27";
const plain: ListFilter = { month: "2026-12", words: "", direction: null, categoryId: null, status: null, most: 50 };
const full: ListFilter = {
  month: "2026-05",
  words: "100% & ผัก",
  direction: "income",
  categoryId: "5f2c8f0e-0000-4000-8000-000000000000",
  status: "check",
  most: 150,
};
const open = (link: string) =>
  readFilter(Object.fromEntries(new URL(link, "https://here.invalid").searchParams), TODAY);

describe("the address of the list", () => {
  test("without anything means this month", () => {
    expect(readFilter({}, TODAY)).toEqual(plain);
  });

  test.each([
    { month: "2026-13" },
    { month: "all of them" },
    { n: "-1" },
    { n: "99999" },
    { n: "51" },
    { n: "1e2" },
    { cat: "x" },
    { in: "both" },
    { status: "deleted" },
    { q: "   " },
    { month: ["2026-01", "2026-02"], q: ["a", "b"], n: ["100", "150"] },
  ])("falls back to that when somebody changed it: %o", (params) => {
    expect(readFilter(params, TODAY)).toEqual(plain);
  });

  test("does not search for a whole book", () => {
    expect(readFilter({ q: "ก".repeat(5000) }, TODAY).words).toHaveLength(100);
  });

  test("leads back to the same list", () => {
    for (const filter of [plain, full, { ...plain, month: "all" }]) {
      expect(open(filterLink(filter, {}))).toEqual(filter);
    }
  });

  test("starts at the top again when something else is chosen", () => {
    expect(open(filterLink(full, { status: null }))).toEqual({ ...full, status: null, most: 50 });
    expect(open(filterLink(full, { most: 200 }))).toEqual({ ...full, most: 200 });
  });

  test("forgets a category of income when expenses are chosen", () => {
    expect(open(filterLink(full, { direction: "expense" })).categoryId).toBeNull();
  });
});
