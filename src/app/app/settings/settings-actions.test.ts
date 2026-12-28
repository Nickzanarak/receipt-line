import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { addBusiness, createTestDb } from "../../../../tests/helpers/db";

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
const { save } = await import("@/app/app/settings/business/actions");
const { close, keep } = await import("@/app/app/settings/close/actions");

const shop = await addBusiness(db, "ร้านมาลี");
const dataOf = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const START = { values: {}, fields: {} };
const deleteAfter = async () =>
  (await db.select().from(schema.businesses).where(eq(schema.businesses.id, shop.businessId)))[0].deleteAfter;
beforeEach(async () => {
  cookie = (await sessionCookie({ userId: shop.userId })).value;
});

test("the settings come back as saved, or as typed with what is wrong", async () => {
  const typed = { name: "มาลี", businessName: "ร้านมาลี  ใหม่", businessType: "", vat: "no", taxId: "123" };
  expect(await save(START, dataOf(typed))).toEqual({ values: typed, fields: { taxId: expect.any(String) } });
  expect(await save(START, dataOf({ ...typed, taxId: "0-1055-61234-56-0" }))).toEqual({
    values: { ...typed, businessName: "ร้านมาลี ใหม่", taxId: "0105561234560" },
    fields: {},
    done: true,
  });
});

test("two open pages do not undo each other", async () => {
  const opened = { name: "มาลี", businessName: "ร้านมาลี ใหม่", businessType: "", vat: "no", taxId: "" };
  await save(START, dataOf(opened));
  const before = JSON.stringify(opened);
  await save(START, dataOf({ ...opened, vat: "yes", taxId: "0105561234560", before }));
  expect(await save(START, dataOf({ ...opened, name: "มาลี ใจดี", before }))).toMatchObject({
    values: { name: "มาลี ใจดี", vat: "yes", taxId: "0105561234560" },
    done: true,
  });
});

test("closing asks for the name of the business, and can be taken back until its time comes", async () => {
  expect(await close({}, dataOf({ name: "ร้านอื่น" }))).toMatchObject({ name: "ร้านอื่น", problem: expect.any(String) });
  expect(await close({}, new FormData())).toMatchObject({ problem: expect.any(String) });
  expect(await deleteAfter()).toBeNull();
  expect(await close({}, dataOf({ name: "ร้านมาลี ใหม่" }))).toEqual({});
  expect(await deleteAfter()).toBeInstanceOf(Date);
  expect(await keep()).toEqual({});
  expect(await deleteAfter()).toBeNull();
  await db.update(schema.businesses).set({ deleteAfter: new Date(Date.now() - 1000) });
  expect(await keep()).toMatchObject({ problem: expect.any(String) });
  await db.update(schema.businesses).set({ deleteAfter: null });
});

test("a stranger does nothing", async () => {
  cookie = undefined;
  expect(await save(START, dataOf({ name: "มาลา" }))).toEqual({ values: { name: "มาลา" }, fields: {}, login: true });
  for (const run of [() => close({}, dataOf({ name: "ร้านมาลี ใหม่" })), keep]) await expect(run()).rejects.toThrow("goes to /login");
  expect(await deleteAfter()).toBeNull();
});
