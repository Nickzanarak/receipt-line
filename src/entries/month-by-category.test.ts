import { expect, test } from "vitest";
import { withScope } from "@/db/scope";
import { newestEntries } from "@/entries/list-entries";
import { monthTotals } from "@/entries/month";
import { monthByCategory } from "@/entries/month-by-category";
import * as schema from "@/db/schema";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "ร้านมาลี");
const other = await addBusiness(db, "ร้านคนอื่น");
const asShop = <T>(run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: shop.userId }, run);
const [rent] = await db
  .insert(schema.categories)
  .values({ businessId: shop.businessId, direction: "expense", name: "ค่าเช่า", position: 1 })
  .returning();

test("the categories of a month add up to its totals", async () => {
  const income = { direction: "income", categoryId: shop.incomeCategoryId } as const;
  await addTransaction(db, shop, { docDate: "2026-12-01", total: 1010 });
  await addTransaction(db, shop, { docDate: "2026-12-31", total: 25, status: "needs_review", doubts: [{ field: "direction", why: "refund" }] });
  await addTransaction(db, shop, { docDate: "2026-12-05", total: 500_001, categoryId: rent.id });
  await addTransaction(db, shop, { ...income, docDate: "2026-12-15", total: 1_000_000_000_01 });
  // In no sum.
  await addTransaction(db, shop, { docDate: "2026-12-10", total: null, status: "incomplete" });
  await addTransaction(db, shop, { docDate: "2026-12-10", total: 5000, paid: false, kind: "invoice" });
  await addTransaction(db, shop, { docDate: "2026-12-10", total: 7000, deletedAt: new Date() });
  await addTransaction(db, shop, { docDate: "2027-01-01", total: 9000 });
  await addTransaction(db, other, { docDate: "2026-12-10", total: 9000 });

  const { parts, totals, january } = await asShop(async (tx) => ({
    parts: await monthByCategory(tx, shop.businessId, "2026-12"),
    totals: await monthTotals(tx, shop.businessId, "2026-12"),
    january: await monthByCategory(tx, shop.businessId, "2027-01"),
  }));
  expect(parts).toEqual([
    { categoryId: shop.incomeCategoryId, name: "อื่นๆ", direction: "income", total: 1_000_000_000_01, count: 1 },
    { categoryId: rent.id, name: "ค่าเช่า", direction: "expense", total: 500_001, count: 1 },
    { categoryId: shop.expenseCategoryId, name: "อื่นๆ", direction: "expense", total: 1035, count: 2 },
  ]);
  const sumOf = (direction: string) =>
    parts.filter((part) => part.direction === direction).reduce((sum, { total }) => sum + total, 0);
  expect({ income: sumOf("income"), expense: sumOf("expense") }).toEqual({ income: totals.income, expense: totals.expense });
  expect(january).toMatchObject([{ total: 9000, count: 1 }]);
});

test("the newest entries are those added last, whatever their bills say", async () => {
  const added = (minutes: number) => new Date(Date.now() + minutes * 60_000);
  const old = await addTransaction(db, shop, { docDate: "2025-01-01", createdAt: added(2) });
  const last = await addTransaction(db, shop, { docDate: "2024-01-01", createdAt: added(3) });
  await addTransaction(db, shop, { deletedAt: new Date(), createdAt: added(4) });
  await addTransaction(db, other, { createdAt: added(5) });
  const newest = await asShop((tx) => newestEntries(tx, shop.businessId, 2));
  expect(newest.map(({ id }) => id)).toEqual([last.id, old.id]);
});
