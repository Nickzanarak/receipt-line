import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { blankValues } from "@/app/app/entries/[id]/entry-values";
import { sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { addBusiness, createTestDb } from "../../../../../tests/helpers/db";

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
const { addTyped } = await import("@/app/app/entries/new/actions");

const shop = await addBusiness(db, "shop");
beforeEach(async () => {
  cookie = (await sessionCookie({ userId: shop.userId })).value;
  await db.delete(schema.transactions);
});
const START = { tries: 0, fields: {}, formId: "" };
const newId = () => crypto.randomUUID();
const form = (formId: string, change: Record<string, string> = {}) => {
  const data = new FormData();
  const typed = { ...blankValues("2026-12-27"), total: "65", description: "กาแฟ", ...change, formId };
  for (const [name, value] of Object.entries(typed)) data.set(name, value);
  return data;
};
const add = (change?: Record<string, string>, id = newId()) => addTyped(START, form(id, change));
const entries = () => db.select().from(schema.transactions).orderBy(schema.transactions.createdAt);

test("a typed entry is saved once, and the list says so", async () => {
  const id = newId();
  const first = await add({}, id);
  expect(first).toEqual({ tries: 1, fields: {}, formId: expect.any(String), goTo: expect.stringMatching(/^\/app\/entries\?month=2026-12&added=/) });
  expect(await add({}, id)).toMatchObject({ goTo: first.goTo });
  expect(await entries()).toMatchObject([
    { total: 6500, direction: "expense", docDate: "2026-12-27", description: "กาแฟ", paid: true, sourceChannel: "web", status: "saved" },
  ]);
});

test("the form is ready for another entry once one is saved, and not before", async () => {
  const id = newId();
  expect(await add({ total: "" }, id)).toMatchObject({ formId: id });
  const { formId } = await add({}, id);
  await add({ total: "120", description: "น้ำแข็ง" }, formId);
  expect(await entries()).toMatchObject([{ total: 6500 }, { total: 12000, description: "น้ำแข็ง" }]);
});

test("what was corrected after an answer got lost is what counts", async () => {
  const id = newId();
  await add({}, id);
  await add({ total: "70", vendorName: "ร้านลุง" }, id);
  expect(await entries()).toMatchObject([{ total: 7000, vendorName: "ร้านลุง", description: "กาแฟ" }]);
});

test("amounts that do not add up open the entry", async () => {
  expect(await add({ subtotal: "50", vat: "3" })).toMatchObject({ goTo: expect.stringMatching(/^\/app\/entries\/[0-9a-f-]{36}$/) });
});

test("what is missing is named, and nothing is saved", async () => {
  expect(await add({ total: "", description: " " })).toMatchObject({
    tries: 1,
    values: { total: "" },
    fields: { total: "ใส่ยอดเงิน", description: expect.any(String) },
  });
  // Not from our page.
  expect(await addTyped(START, new FormData())).toMatchObject({ problem: expect.any(String) });
  expect(await addTyped(START, form("x"))).toMatchObject({ problem: expect.any(String) });
  expect(await entries()).toEqual([]);
});

test("a suspended or closed account adds nothing, and a login that ended loses nothing", async () => {
  await db.update(schema.users).set({ status: "suspended" }).where(eq(schema.users.id, shop.userId));
  expect(await add()).toMatchObject({ problem: expect.stringContaining("ระงับ") });
  await db.update(schema.users).set({ status: "active" }).where(eq(schema.users.id, shop.userId));
  await db.update(schema.businesses).set({ deleteAfter: new Date("2099-01-04T17:00:00Z") }).where(eq(schema.businesses.id, shop.businessId));
  expect(await add()).toMatchObject({ problem: expect.stringContaining("5 ม.ค. 2642") });
  await db.update(schema.businesses).set({ deleteAfter: null });
  cookie = undefined;
  expect(await add()).toMatchObject({ login: true, values: { total: "65" } });
  expect(await entries()).toEqual([]);
});
