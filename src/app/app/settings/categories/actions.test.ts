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
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`);
  },
}));
const { add, remove, rename } = await import("@/app/app/settings/categories/actions");

const shop = await addBusiness(db, "shop");
const START = { tries: 0 };
const named = (name: string) => {
  const data = new FormData();
  data.set("name", name);
  return data;
};
const status = (value: "active" | "suspended") =>
  db.update(schema.users).set({ status: value }).where(eq(schema.users.id, shop.userId));
beforeEach(async () => {
  cookie = (await sessionCookie({ userId: shop.userId })).value;
});
const find = async (name: string) =>
  (await db.select().from(schema.categories).where(eq(schema.categories.name, name)))[0];

test("a category is added, renamed and removed", async () => {
  expect(await add("expense", START, named("ค่ารถ"))).toEqual({ tries: 1, done: true });
  const { id } = await find("ค่ารถ");
  expect(await rename(id, START, named(" "))).toMatchObject({ problem: expect.any(String), name: " " });
  expect(await rename(id, START, named("ค่าเดินทาง"))).toEqual({ tries: 1, done: true });
  expect(await remove(id, START)).toEqual({ tries: 1, done: true });
  expect(await find("ค่าเดินทาง")).toBeUndefined();
});

test("a wrong side, a wrong ID, a suspended account and a stranger change nothing", async () => {
  expect(await add("x" as "expense", START, named("ก"))).toMatchObject({ problem: expect.any(String) });
  expect(await rename("x", START, named("ก"))).toMatchObject({ problem: expect.any(String) });
  await status("suspended");
  expect(await add("expense", START, named("ก"))).toMatchObject({ problem: expect.stringContaining("ระงับ") });
  await status("active");
  cookie = undefined;
  await expect(add("expense", START, named("ก"))).rejects.toThrow("goes to /login?next=%2Fapp%2Fsettings%2Fcategories");
  expect(await find("ก")).toBeUndefined();
});
