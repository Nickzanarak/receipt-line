import { expect, test } from "vitest";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";

test("a new business starts with the 16 categories of the design, none twice", () => {
  const { expense, income } = DEFAULT_CATEGORIES;
  expect([expense.length, income.length]).toEqual([13, 3]);
  for (const names of [expense, income]) {
    expect(new Set(names).size).toBe(names.length);
    // Where checkBill puts a bill that fits nowhere else.
    expect(names.at(-1)).toBe("อื่นๆ");
  }
});
