import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { changeEntry } from "@/entries/change-entry";
import { editEntry } from "@/entries/edit-entry";
import { getFullEntry } from "@/entries/entry";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const asShop = <T>(run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: shop.userId }, run);
const before = new Date("2026-12-26T03:00:00Z");
const add = (change: Parameters<typeof addTransaction>[2] = {}) =>
  addTransaction(db, shop, { updatedAt: before, vendorName: "ร้านเดิม", ...change });
const edit = (id: string, change: Parameters<typeof editEntry>[3], options: Partial<Parameters<typeof editEntry>[4]> = {}) =>
  asShop((tx) => editEntry(tx, shop, id, change, { seen: before, confirm: false, ...options }));
const historyOf = (id: string) => db.select().from(schema.auditLog).where(eq(schema.auditLog.transactionId, id));

test("an entry is changed when it is still as the person saw it", async () => {
  const { id } = await add();
  expect(await edit(id, { vendorName: "ร้านใหม่", vendorTaxId: "0105561234560", branch: null, total: 7000 })).toMatchObject({ ok: true });
  expect(await asShop((tx) => getFullEntry(tx, id))).toMatchObject({
    vendorName: "ร้านใหม่",
    vendorTaxId: "0105561234560",
    total: 7000,
    file: null,
  });
  expect(await historyOf(id)).toMatchObject([
    { action: "edit", changes: { vendorTaxId: { from: null, to: "0105561234560" } } },
  ]);
});

test("nothing is written over what was said in the chat meanwhile", async () => {
  const { id } = await add();
  await asShop((tx) => changeEntry(tx, shop, id, { total: 9900 }));
  expect(await edit(id, { total: 7000 })).toEqual({ ok: false, why: "changed_meanwhile" });
  expect(await edit(id, {}, { confirm: true })).toMatchObject({ ok: true });
  expect(await asShop((tx) => getFullEntry(tx, id))).toMatchObject({ total: 9900 });
  expect(await historyOf(id)).toHaveLength(1);
});

test("the second tap on the same button changes nothing more", async () => {
  const doubts = [{ field: "docDate", why: "unclear" }] as const;
  const { id } = await add({ status: "needs_review", doubts: [...doubts] });
  const twice = async (...how: [Parameters<typeof editEntry>[3], { confirm: boolean }]) => {
    expect(await edit(id, ...how)).toMatchObject({ ok: true });
    expect(await edit(id, ...how)).toMatchObject({ ok: true });
  };
  await twice({ vendorName: "ร้านใหม่", category: "อื่นๆ" }, { confirm: true });
  expect((await historyOf(id)).map(({ action }) => action).sort()).toEqual(["confirm", "edit"]);
});

test("saving leaves other doubts, and confirming settles them", async () => {
  const { id } = await add({ status: "needs_review", doubts: [{ field: "docDate", why: "unclear" }] });
  expect(await edit(id, { vendorName: "ร้านใหม่" })).toMatchObject({ ok: true, entry: { status: "needs_review" } });
  const { updatedAt } = (await asShop((tx) => getFullEntry(tx, id)))!;
  expect(await edit(id, {}, { seen: updatedAt, confirm: true })).toMatchObject({ entry: { status: "saved", doubts: [] } });
});

test("confirming does not hide a new problem that the person has not seen yet", async () => {
  const { id } = await add({ subtotal: 6075, vat: 425, status: "needs_review", doubts: [{ field: "docDate", why: "unclear" }] });
  expect(await edit(id, { vat: 9900 }, { confirm: true })).toMatchObject({
    entry: { status: "needs_review", doubts: [{ field: "docDate" }, { field: "vat", why: "sum_mismatch" }] },
  });
});

test("the entry of somebody else, or one that does not exist, is not found", async () => {
  const theirs = await addTransaction(db, other, { updatedAt: before });
  for (const id of [theirs.id, crypto.randomUUID()]) {
    expect(await edit(id, { total: 1 })).toEqual({ ok: false, why: "not_found" });
  }
  expect(await asShop((tx) => getFullEntry(tx, theirs.id))).toBeNull();
});

test("only the very category that was chosen is saved", async () => {
  await db.insert(schema.categories).values({ businessId: shop.businessId, direction: "expense", name: "อาหารและรับรอง", position: 1 });
  const { id } = await add();
  // Renamed since the page was opened. Words in the chat may mean the similar one, a choice in a list does not.
  expect(await edit(id, { category: "อาหาร" })).toMatchObject({ ok: false, why: "no_such_category" });
  expect(await edit(id, { category: "อาหารและรับรอง" })).toMatchObject({ ok: true, entry: { category: "อาหารและรับรอง" } });
});
