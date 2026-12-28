import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import { businesses, invites, serviceSettings, userIdentities } from "@/db/schema";
import { nameOwner } from "@/service/name-owner";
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
const { giveCode, saveBudget, saveQuota, setStatus, takeBackCode } = await import("@/app/app/owner/actions");

const owner = await addBusiness(db, "เจ้าของระบบ");
await db.insert(userIdentities).values({ channel: "line", externalId: "U-owner", userId: owner.userId });
await nameOwner(db);
const shop = await addBusiness(db, "ร้านมาลี");

const START = { tries: 0 };
const typed = (value: string) => {
  const data = new FormData();
  data.set("value", value);
  return data;
};
const shopNow = async () => (await db.select().from(businesses).where(eq(businesses.id, shop.businessId)))[0];
const budget = async () => (await db.select().from(serviceSettings))[0].aiBudgetUsd;
const logIn = async (userId: string) => {
  cookie = (await sessionCookie({ userId })).value;
};
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await logIn(owner.userId);
  await db.delete(invites);
  await db.update(businesses).set({ monthlyQuota: 100, status: "active" });
  await db.update(serviceSettings).set({ aiBudgetUsd: 1 });
});

test.each([
  ["250", 250],
  [" 1,500 ", 1500],
  ["๓๐๐", 300],
  ["0", 0],
])("a quota typed as %j", async (text, wanted) => {
  expect(await saveQuota(shop.businessId, START, typed(text))).toEqual({ tries: 1, value: String(wanted), done: true });
  expect((await shopNow()).monthlyQuota).toBe(wanted);
});

test.each(["", "-5", "1.5", "มาก", "1000000"])("%j is no quota", async (text) => {
  expect(await saveQuota(shop.businessId, START, typed(text))).toEqual({ tries: 1, value: text, problem: expect.any(String) });
  expect((await shopNow()).monthlyQuota).toBe(100);
});

test.each([
  ["2.5", 2.5],
  ["$3", 3],
  ["1,000", 1000],
  ["0", 0],
])("a budget typed as %j", async (text, wanted) => {
  expect(await saveBudget(START, typed(text))).toMatchObject({ done: true });
  expect(await budget()).toBe(wanted);
});

test.each(["", "-1", "1,50", "1.234", "1001", "หนึ่ง"])("%j is no budget", async (text) => {
  expect(await saveBudget(START, typed(text))).toMatchObject({ value: text, problem: expect.any(String) });
  expect(await budget()).toBe(1);
});

test("a customer is suspended and let in again", async () => {
  expect(await setStatus(shop.businessId, "suspended", START)).toMatchObject({ done: true });
  expect((await shopNow()).status).toBe("suspended");
  expect(await setStatus(shop.businessId, "active", START)).toMatchObject({ done: true });
  expect((await shopNow()).status).toBe("active");
  expect(await setStatus(shop.businessId, "deleted" as never, START)).toMatchObject({ problem: expect.any(String) });
  for (const id of ["x", crypto.randomUUID()]) {
    expect(await setStatus(id, "active", START)).toMatchObject({ problem: "ไม่พบลูกค้ารายนี้แล้ว" });
  }
});

test("a code is made and taken back", async () => {
  expect(await giveCode(null, START)).toMatchObject({ done: true });
  const [{ id }] = await db.select().from(invites);
  expect(await takeBackCode(id, START)).toMatchObject({ done: true });
  expect(await db.$count(invites)).toBe(0);
  expect(await takeBackCode(id, START)).toMatchObject({ problem: expect.any(String) });
  expect(await giveCode(crypto.randomUUID(), START)).toMatchObject({ problem: expect.any(String) });
});

test("a customer who calls these changes nothing, and a stranger goes to the login", async () => {
  await db.insert(invites).values({ code: "SECRETCODE" });
  const [{ id }] = await db.select().from(invites);
  const all = [
    () => saveQuota(shop.businessId, START, typed("9999")),
    () => saveBudget(START, typed("900")),
    () => setStatus(owner.businessId, "suspended", START),
    () => giveCode(null, START),
    () => takeBackCode(id, START),
  ];
  await logIn(shop.userId);
  for (const call of all) expect(await call()).toMatchObject({ problem: expect.any(String) });
  cookie = undefined;
  for (const call of all) await expect(call()).rejects.toThrow("goes to /login");
  expect((await shopNow()).monthlyQuota).toBe(100);
  expect(await budget()).toBe(1);
  expect(await db.select().from(invites)).toMatchObject([{ code: "SECRETCODE" }]);
  expect(await db.$count(businesses, eq(businesses.status, "suspended"))).toBe(0);
});
