import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { categoriesOf } from "@/entries/categories";
import { addCategory, categoriesInUse, removeCategory, renameCategory } from "@/entries/edit-categories";
import { addBusiness, addTransaction, createTestDb, type TestBusiness } from "../../tests/helpers/db";

const db = await createTestDb();
const other = await addBusiness(db, "other");
const as = <T>(who: TestBusiness, run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: who.userId }, run);
const add = (who: TestBusiness, name: string, direction: "expense" | "income" = "expense") =>
  as(who, (tx) => addCategory(tx, who, { direction, name }));
const names = async (who: TestBusiness, direction = "expense") =>
  (await as(who, (tx) => categoriesOf(tx, who.businessId))).filter((c) => c.direction === direction).map((c) => c.name);
const idOf = async (who: TestBusiness, name: string) =>
  (await as(who, (tx) => categoriesOf(tx, who.businessId))).find((c) => c.name === name)!.id;

test("a new category stands before the one for everything else", async () => {
  const shop = await addBusiness(db);
  expect(await add(shop, "  ค่า   น้ำแข็ง ")).toEqual({ ok: true });
  expect(await add(shop, "ค่าส่ง")).toEqual({ ok: true });
  expect(await names(shop)).toEqual(["ค่า น้ำแข็ง", "ค่าส่ง", "อื่นๆ"]);
  expect(await add(shop, "ค่าส่ง", "income")).toEqual({ ok: true });
});

test("names that cannot be used say why", async () => {
  const shop = await addBusiness(db);
  await add(shop, "Ads Online");
  expect(await add(shop, "ads  online")).toEqual({ ok: false, why: "name_taken" });
  expect(await add(shop, "อื่นๆ")).toEqual({ ok: false, why: "name_taken" });
  expect(await add(shop, "  ")).toEqual({ ok: false, why: "name_missing" });
  expect(await add(shop, "ก".repeat(41))).toEqual({ ok: false, why: "name_too_long" });
  expect(await add(shop, "ก".repeat(40))).toEqual({ ok: true });
});

test("a business has at most 30, also when two are added at once", async () => {
  const shop = await addBusiness(db);
  for (let i = 0; i < 27; i++) expect(await add(shop, `หมวด ${i}`)).toEqual({ ok: true });
  const both = await Promise.all([add(shop, "ที่ 30"), add(shop, "ที่ 31")]);
  expect(both).toEqual([{ ok: true }, { ok: false, why: "too_many" }]);
});

test("a new name shows on the entries that are there", async () => {
  const shop = await addBusiness(db);
  await add(shop, "ค่ารถ");
  await add(shop, "ค่าส่ง");
  const id = await idOf(shop, "ค่ารถ");
  const rename = (name: string, category = id, who = shop) => as(who, (tx) => renameCategory(tx, who, category, name));
  expect(await rename("ค่าเดินทาง")).toEqual({ ok: true });
  expect(await rename("ค่าเดินทาง")).toEqual({ ok: true });
  expect(await rename("ค่าส่ง")).toEqual({ ok: false, why: "name_taken" });
  expect(await rename("อะไรก็ได้", shop.expenseCategoryId)).toEqual({ ok: false, why: "fixed" });
  expect(await rename("ของฉัน", id, other)).toEqual({ ok: false, why: "not_found" });
  expect(await names(shop)).toEqual(["ค่าเดินทาง", "ค่าส่ง", "อื่นๆ"]);
});

test("removing one moves its entries, also those in the trash", async () => {
  const shop = await addBusiness(db);
  await add(shop, "ค่ารถ");
  const id = await idOf(shop, "ค่ารถ");
  await addTransaction(db, shop, { categoryId: id });
  await addTransaction(db, shop, { categoryId: id, deletedAt: new Date() });
  await addTransaction(db, shop);
  const inUse = await as(shop, (tx) => categoriesInUse(tx, shop.businessId));
  expect(inUse.find((category) => category.id === id)).toMatchObject({ name: "ค่ารถ", count: 2, isFixed: false });
  expect(inUse.find(({ name, direction }) => name === "อื่นๆ" && direction === "income")).toMatchObject({ count: 0, isFixed: true });

  const remove = (category: string, who = shop) => as(who, (tx) => removeCategory(tx, who, category));
  expect(await remove(id, other)).toEqual({ ok: false, why: "not_found" });
  expect(await remove(shop.expenseCategoryId)).toEqual({ ok: false, why: "fixed" });
  expect(await remove(id)).toEqual({ ok: true });
  expect(await remove(id)).toEqual({ ok: false, why: "not_found" });
  expect(await names(shop)).toEqual(["อื่นๆ"]);
  expect(await db.$count(schema.transactions, eq(schema.transactions.categoryId, shop.expenseCategoryId))).toBe(3);
  expect(await db.select().from(schema.auditLog).where(eq(schema.auditLog.businessId, shop.businessId))).toMatchObject([
    { action: "remove_category", userId: shop.userId, transactionId: null, changes: { category: { from: "ค่ารถ", to: "อื่นๆ" }, entries: { from: 2, to: 0 } } },
  ]);
});
