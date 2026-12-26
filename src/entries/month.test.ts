import { expect, test } from "vitest";
import { withScope } from "@/db/scope";
import { monthTotals } from "@/entries/month";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "ร้านมาลี");
const other = await addBusiness(db, "ร้านคนอื่น");
const totals = (month: string) => withScope(db, { userId: shop.userId }, (tx) => monthTotals(tx, shop.businessId, month));

test("a month without entries is all zero", async () => {
  expect(await totals("2026-11")).toEqual({ income: 0, expense: 0, net: 0, count: 0, toCheck: 0, unpaid: 0 });
});

test("adds up what was paid in the month, to the satang", async () => {
  const income = { direction: "income", categoryId: shop.incomeCategoryId } as const;
  await addTransaction(db, shop, { docDate: "2026-12-01", total: 10 });
  await addTransaction(db, shop, { docDate: "2026-12-31", total: 20 });
  await addTransaction(db, shop, { ...income, docDate: "2026-12-15", total: 1_000_000_000_01 });
  // Counts, but somebody should look at it.
  const doubts = [{ field: "total", why: "unclear" }] as const;
  await addTransaction(db, shop, { docDate: "2026-12-10", total: 100, status: "needs_review", doubts: [...doubts] });
  // These do not count.
  await addTransaction(db, shop, { docDate: "2026-12-10", total: null, status: "incomplete" });
  await addTransaction(db, shop, { docDate: "2026-12-10", total: 5000, paid: false, kind: "invoice" });
  await addTransaction(db, shop, { docDate: "2026-12-10", total: 7000, deletedAt: new Date() });
  await addTransaction(db, shop, { docDate: "2026-11-30", total: 9000 });
  await addTransaction(db, shop, { docDate: "2027-01-01", total: 9000 });
  await addTransaction(db, other, { docDate: "2026-12-10", total: 9000 });
  expect(await totals("2026-12")).toEqual({
    income: 1_000_000_000_01,
    expense: 130,
    net: 999_999_998_71,
    count: 4,
    toCheck: 2,
    unpaid: 1,
  });
});
