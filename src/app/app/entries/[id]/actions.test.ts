import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { formValues } from "@/app/app/entries/[id]/entry-values";
import { sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { changeEntry } from "@/entries/change-entry";
import { getFullEntry } from "@/entries/entry";
import { addBusiness, addTransaction, createTestDb } from "../../../../../tests/helpers/db";

const db = await createTestDb();
let cookie: string | undefined;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`);
  },
}));
const { restoreFromList, restoreHere, saveEntry, trashFromForm } = await import("@/app/app/entries/[id]/actions");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
beforeEach(async () => {
  cookie = (await sessionCookie({ userId: shop.userId })).value;
});

const rowOf = async (id: string) =>
  (await db.select().from(schema.transactions).where(eq(schema.transactions.id, id)))[0];
/** What the page of this entry sends when these fields are changed. */
async function formOf(id: string, change: Record<string, string> = {}) {
  const entry = await withScope(db, { userId: shop.userId }, (tx) => getFullEntry(tx, id));
  const before = entry ? formValues(entry) : {};
  const data = new FormData();
  for (const [name, value] of Object.entries({ ...before, ...change })) data.set(name, value);
  data.set("before", JSON.stringify(before));
  data.set("seen", String(entry?.updatedAt.getTime() ?? 0));
  return data;
}
const START = { tries: 0, fields: {} };

test("a corrected bill is saved, and an untouched doubt stays", async () => {
  const doubts = [{ field: "docNumber", why: "unclear" }, { field: "total", why: "unclear" }] as const;
  const { id } = await addTransaction(db, shop, { status: "needs_review", doubts: [...doubts] });
  expect(await saveEntry(id, START, await formOf(id, { total: "70" }))).toMatchObject({ fields: {}, done: "saved" });
  expect(await rowOf(id)).toMatchObject({ total: 7000, status: "needs_review", doubts: [doubts[0]] });
  expect(await saveEntry(id, START, await formOf(id, { intent: "confirm" }))).toMatchObject({ done: "confirmed" });
  expect(await rowOf(id)).toMatchObject({ status: "saved", doubts: [] });
});

test("a wrong field keeps everything that was typed", async () => {
  const { id } = await addTransaction(db, shop);
  const form = await formOf(id, { total: "ห้าสิบ", vendorName: "ร้านดาว" });
  expect(await saveEntry(id, START, form)).toMatchObject({
    values: { total: "ห้าสิบ", vendorName: "ร้านดาว" },
    fields: { total: expect.any(String) },
  });
  expect(await saveEntry(id, START, await formOf(id, { total: "100,000,000", vat: "123456789" }))).toMatchObject({
    fields: { total: expect.stringContaining("99,999,999.99"), vat: expect.stringContaining("99,999,999.99") },
  });
  expect(await rowOf(id)).toMatchObject({ total: 6500, vendorName: null });
});

test("two taps on save write one line of history", async () => {
  const { id } = await addTransaction(db, shop);
  const form = await formOf(id, { vendorName: "ร้านดาว", total: "70" });
  await saveEntry(id, START, form);
  expect(await saveEntry(id, START, form)).toMatchObject({ done: "saved" });
  expect(await db.$count(schema.auditLog, eq(schema.auditLog.transactionId, id))).toBe(1);
});

test("what the chat changed meanwhile is shown, and only what was typed goes over it", async () => {
  const { id } = await addTransaction(db, shop, { vendorName: "ร้านเดิม", updatedAt: new Date("2026-12-26T03:00:00Z") });
  const form = await formOf(id, { total: "70" });
  await withScope(db, { userId: shop.userId }, (tx) =>
    changeEntry(tx, shop, id, { total: 9900, vendorName: "ร้านใหม่" }),
  );
  const state = await saveEntry(id, START, form);
  expect(state).toMatchObject({
    values: { total: "70", vendorName: "ร้านใหม่" },
    before: { total: "99.00", vendorName: "ร้านใหม่" },
    fields: { total: expect.stringContaining("99.00") },
    problem: expect.any(String),
  });
  expect(await rowOf(id)).toMatchObject({ total: 9900 });

  const again = new FormData();
  for (const [name, value] of Object.entries(state.values!)) again.set(name, value);
  again.set("before", JSON.stringify(state.before));
  again.set("seen", String(state.seen));
  expect(await saveEntry(id, state, again)).toMatchObject({ done: "saved" });
  expect(await rowOf(id)).toMatchObject({ total: 7000, vendorName: "ร้านใหม่" });
});

test("a category of the other side is refused", async () => {
  const { id } = await addTransaction(db, shop);
  expect(await saveEntry(id, START, await formOf(id, { category: "ไม่มีหมวดนี้" }))).toMatchObject({
    fields: { category: expect.any(String) },
  });
});

test("deleting goes back to the same list, from where it can be undone", async () => {
  const { id } = await addTransaction(db, shop);
  const back = "month=2026-12&status=check&evil=//x";
  await expect(trashFromForm(id, back)).rejects.toThrow(`goes to /app/entries?month=2026-12&status=check&deleted=${id}`);
  expect((await rowOf(id)).deletedAt).not.toBeNull();
  await expect(restoreFromList(id, back)).rejects.toThrow("goes to /app/entries?month=2026-12&status=check");
  expect((await rowOf(id)).deletedAt).toBeNull();
  await expect(trashFromForm(id, back)).rejects.toThrow();
  await restoreHere(id);
  expect((await rowOf(id)).deletedAt).toBeNull();
});

test("nobody reaches the entry of somebody else", async () => {
  const { id } = await addTransaction(db, other);
  const form = await formOf(id, { total: "1", description: "x" });
  expect(await saveEntry(id, START, form)).toMatchObject({ problem: expect.any(String) });
  await expect(trashFromForm(id, "")).rejects.toThrow("goes to /app/entries");
  expect(await rowOf(id)).toMatchObject({ total: 6500, deletedAt: null });
  cookie = undefined;
  // Nothing that was typed is lost when the login has ended.
  expect(await saveEntry(id, START, form)).toMatchObject({ login: true, values: { total: "1", description: "x" }, before: {}, fields: {} });
  await expect(trashFromForm(id, "")).rejects.toThrow("goes to /login");
  await expect(restoreHere(id)).rejects.toThrow("goes to /login");
});
