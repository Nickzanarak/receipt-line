import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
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
const { add, end, pause, save } = await import("@/app/app/settings/monthly/actions");
const { saveReminders } = await import("@/app/app/settings/reminders/actions");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const START = { tries: 0, fields: {} };
const dataOf = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const RENT = { direction: "expense", description: "ค่าเช่า", total: "8,000", category: "อื่นๆ", day: "5" };
const all = () => db.select().from(schema.monthlyEntries);
const logIn = async ({ userId }: { userId: string }) => void (cookie = (await sessionCookie({ userId })).value);
beforeEach(async () => {
  await db.delete(schema.monthlyEntries);
  await logIn(shop);
});

test("one is set up once, changed, paused, used again and ended", async () => {
  const formId = crypto.randomUUID();
  const added = await add(START, dataOf({ ...RENT, formId }));
  expect(added).toEqual({ tries: 1, fields: {}, done: true, formId: expect.any(String) });
  expect(added.formId).not.toBe(formId);
  await add(START, dataOf({ ...RENT, formId }));
  const [{ id, ...saved }] = await all();
  expect(await all()).toHaveLength(1);
  expect(saved).toMatchObject({ total: 800000, day: 5, description: "ค่าเช่า", createdBy: shop.userId });

  expect(await save(id, START, dataOf({ ...RENT, total: "8500", day: "31" }))).toMatchObject({ done: true });
  expect(await pause(id, true, START)).toMatchObject({ done: true });
  expect(await all()).toMatchObject([{ total: 850000, day: 31, paused: true }]);
  expect(await pause(id, false, START)).toMatchObject({ done: true });
  expect(await all()).toMatchObject([{ paused: false }]);
  expect(await end(id, START)).toMatchObject({ done: true });
  expect(await all()).toEqual([]);
  expect(await save(id, START, dataOf(RENT))).toMatchObject({ problem: expect.stringContaining("ยกเลิกไปแล้ว") });
});

test("what is wrong is said at its field, and what was typed stays", async () => {
  const typed = { ...RENT, description: " ", total: "ฟรี", day: "32" };
  const state = await add(START, dataOf({ ...typed, formId: crypto.randomUUID() }));
  expect(Object.keys(state.fields).sort()).toEqual(["day", "description", "total"]);
  expect(state.values).toEqual(typed);
  expect(await all()).toEqual([]);
});

test("a stranger, another customer and a suspended account change nothing", async () => {
  await add(START, dataOf({ ...RENT, formId: crypto.randomUUID() }));
  const before = await all();
  const [{ id }] = before;
  const tryAll = async () => [await save(id, START, dataOf({ ...RENT, total: "1" })), await pause(id, true, START), await end(id, START)];
  await logIn(other);
  await tryAll();
  await db.update(schema.users).set({ status: "suspended" }).where(eq(schema.users.id, shop.userId));
  await logIn(shop);
  for (const state of await tryAll()) expect(state.problem).toContain("ระงับ");
  await db.update(schema.users).set({ status: "active" });
  cookie = undefined;
  for (const state of await tryAll()) expect(state.login).toBe(true);
  expect(await all()).toEqual(before);
});

test("reminders are turned off and on, and it is noted who did", async () => {
  const now = async () => {
    const [{ remindDue, monthSummary }] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, shop.businessId));
    return { remindDue, monthSummary };
  };
  const state = { values: {}, fields: {} };
  expect(await now()).toEqual({ remindDue: true, monthSummary: true });
  expect(await saveReminders(state, dataOf({ remindDue: "off", monthSummary: "on" }))).toMatchObject({ done: true });
  expect(await now()).toEqual({ remindDue: false, monthSummary: true });
  await saveReminders(state, dataOf({ remindDue: "nonsense", monthSummary: "off" }));
  expect(await now()).toEqual({ remindDue: false, monthSummary: false });
  expect((await db.select().from(schema.auditLog)).filter(({ action }) => action === "change_settings")).toHaveLength(2);
  cookie = undefined;
  expect(await saveReminders(state, dataOf({ remindDue: "on" }))).toMatchObject({ login: true });
  expect((await now()).remindDue).toBe(false);
  expect((await db.select().from(schema.businesses).where(eq(schema.businesses.id, other.businessId)))[0].remindDue).toBe(true);
});
