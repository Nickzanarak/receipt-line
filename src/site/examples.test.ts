import { expect, test } from "vitest";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";
import { cardOf } from "@/chat/actions";
import { menuWord } from "@/chat/menu";
import { parseChange } from "@/chat/parse-change";
import { parseNote } from "@/chat/parse-note";
import { takeWhen } from "@/chat/parse-when";
import { CHANGES, COFFEE, COFFEE_CHANGED, MENU_WORDS, NOTES, READ_BILLS, READ_ON, SAMPLE_LIST, WHENS } from "@/site/examples";

// What the website tells people to type has to work.

test.each(NOTES)("the bot notes down %j", ({ type, items, income, daysAgo }) => {
  const parsed = parseNote(type);
  if (parsed.kind !== "items") throw new Error(`it is ${parsed.kind}`);
  expect(parsed.items.map(({ total }) => total / 100)).toEqual(items);
  expect(parsed.items.every(({ direction }) => (direction === "income") === Boolean(income))).toBe(true);
  expect(parsed.items.every((item) => item.daysAgo === (daysAgo ?? 0))).toBe(true);
});

test.each(CHANGES)("the bot corrects with %j", ({ type, field }) => {
  const parsed = parseChange(type, "2026-12-28");
  if (parsed.kind !== "change") throw new Error(`it is ${parsed.kind}`);
  expect(Object.keys(parsed.change)).toEqual([field]);
});

test.each(WHENS)("the bot understands when in %j", ({ type, kind }) => {
  const when = takeWhen(type, "2027-01-02");
  expect(when.kind).toBe(kind);
  expect(parseNote("rest" in when ? when.rest : "")).toMatchObject({ kind: "items" });
});

test.each(MENU_WORDS)("the bot answers %j", ({ type }) => {
  expect(menuWord(type)).not.toBeNull();
});

test("what is typed on the front page does what the page shows", () => {
  const note = parseNote("กาแฟ 65");
  const change = parseChange(COFFEE_CHANGED.type, "2026-12-29");
  expect(note).toMatchObject({ kind: "items", items: [{ description: COFFEE.description, total: COFFEE.total }] });
  expect(change).toMatchObject({ kind: "change", change: { total: COFFEE_CHANGED.entry.total } });
});

test.each(Object.entries(READ_BILLS))("%s has an amount, a date and a category that we know", (_, entry) => {
  const { total, vat, docDate, category } = entry;
  expect(cardOf(entry).kind).toBe("card");
  expect(total).toBeGreaterThan(0);
  expect(vat ?? 0).toBeLessThanOrEqual(Math.round(((total ?? 0) * 7) / 100));
  expect(docDate <= READ_ON).toBe(true);
  expect(DEFAULT_CATEGORIES.expense).toContain(category);
});

test("the month on the front page is one month, newest first", () => {
  const dates = SAMPLE_LIST.map(({ entry }) => entry.docDate);
  expect(new Set(dates.map((date) => date.slice(0, 7))).size).toBe(1);
  expect(dates).toEqual([...dates].sort().reverse());
});
