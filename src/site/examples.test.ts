import { expect, test } from "vitest";
import { cardOf } from "@/chat/actions";
import { menuWord } from "@/chat/menu";
import { parseChange } from "@/chat/parse-change";
import { parseNote } from "@/chat/parse-note";
import { CHANGES, MENU_WORDS, NOTES, SAMPLE_BILL, SAMPLE_LIST } from "@/site/examples";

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

test.each(MENU_WORDS)("the bot answers %j", ({ type }) => {
  expect(menuWord(type)).not.toBeNull();
});

test("the card on the front page is one that the bot could send", () => {
  expect(cardOf(SAMPLE_BILL).kind).toBe("card");
  expect(SAMPLE_BILL.vat).toBe(Math.round(((SAMPLE_BILL.total ?? 0) * 7) / 107));
  expect(SAMPLE_LIST.some(({ id }) => id === SAMPLE_BILL.id)).toBe(true);
});
