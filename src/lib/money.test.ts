import { expect, test } from "vitest";
import { formatBaht, parseBaht } from "@/lib/money";

test.each([
  ["1,284.00", 128400],
  ["฿1,284", 128400],
  ["1284.5", 128450],
  ["๑,๒๘๔.๕๐", 128450],
  ["65 บาท", 6500],
  ["-50.00", -5000],
  ["0.29", 29],
  // how "no satang" is written by hand
  ["1,250.-", 125000],
  ["๑,๒๕๐.-", 125000],
  ["1,250 -", 125000],
  ["450,-", 45000],
  ["450.- บาท", 45000],
  ["1,250=", 125000],
  // other ways to print the currency or the sign
  ["500 Baht", 50000],
  ["Bt 500", 50000],
  ["Bt.500.00", 50000],
  ["1,284.00 บาทถ้วน", 128400],
  ["+500.00", 50000],
])("parseBaht(%s)", (text, want) => expect(parseBaht(text)).toBe(want));

test.each(["", "abc", "12.345", "1.284,00", "12,34.00", "1 2", "20.00-", "-"])(
  "parseBaht rejects %j",
  (text) => expect(parseBaht(text)).toBeNull(),
);

test("formatBaht", () => {
  expect(formatBaht(128400)).toBe("1,284.00");
  expect(formatBaht(-5)).toBe("-0.05");
});
