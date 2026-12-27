import { expect, test } from "vitest";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { hasTypedTooMuch } from "@/entries/save-notes";
import { saveTyped } from "@/entries/save-typed";
import { addBusiness, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "shop");
const asShop = <T>(run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: shop.userId }, run);
const coffee = { direction: "expense", total: 6500, docDate: "2026-12-27", category: "อื่นๆ", description: "กาแฟ", paid: true } as const;

test("what is typed on the web becomes an entry, and a second tap finds it", async () => {
  const id = crypto.randomUUID();
  const first = await asShop((tx) => saveTyped(tx, shop, id, coffee));
  expect(first).toMatchObject({ status: "saved", total: 6500, kind: null, category: "อื่นๆ" });
  expect(await asShop((tx) => saveTyped(tx, shop, id, coffee))).toEqual(first);
  expect(await db.select().from(schema.transactions)).toMatchObject([{ sourceChannel: "web", createdBy: shop.userId }]);
});

test("amounts that do not add up are saved with a warning", async () => {
  expect(await asShop((tx) => saveTyped(tx, shop, crypto.randomUUID(), { ...coffee, subtotal: 6000, vat: 100 }))).toMatchObject({
    status: "needs_review",
    doubts: [{ field: "vat", why: "sum_mismatch" }],
  });
});

test("a category that is not there is the one for everything else", async () => {
  expect(await asShop((tx) => saveTyped(tx, shop, crypto.randomUUID(), { ...coffee, category: "ไม่มี" }))).toMatchObject({ category: "อื่นๆ" });
});

test("typing on the web leaves the chat open", async () => {
  await asShop(async (tx) => {
    for (let i = 0; i < 60; i++) await saveTyped(tx, shop, crypto.randomUUID(), coffee);
  });
  expect(await asShop((tx) => hasTypedTooMuch(tx, shop))).toBe(false);
});
