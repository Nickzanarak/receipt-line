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
const START = { tries: 0, fields: {} };
const form = (change: Record<string, string> = {}) => {
  const data = new FormData();
  const typed = { ...blankValues("2026-12-27"), total: "65", description: "กาแฟ", ...change };
  for (const [name, value] of Object.entries(typed)) data.set(name, value);
  return data;
};
const entries = () => db.select().from(schema.transactions);

test("a typed entry is saved once, and the list says so", async () => {
  const id = crypto.randomUUID();
  await expect(addTyped(id, START, form())).rejects.toThrow(/goes to \/app\/entries\?month=2026-12&added=/);
  await expect(addTyped(id, START, form())).rejects.toThrow("goes to /app/entries");
  expect(await entries()).toMatchObject([
    { total: 6500, direction: "expense", docDate: "2026-12-27", description: "กาแฟ", paid: true, sourceChannel: "web", status: "saved" },
  ]);
});

test("amounts that do not add up open the entry", async () => {
  await expect(addTyped(crypto.randomUUID(), START, form({ subtotal: "50", vat: "3" }))).rejects.toThrow(
    /goes to \/app\/entries\/[0-9a-f-]{36}$/,
  );
});

test("what is missing is named, and nothing is saved", async () => {
  expect(await addTyped(crypto.randomUUID(), START, form({ total: "", description: " " }))).toMatchObject({
    tries: 1,
    values: { total: "" },
    fields: { total: "ใส่ยอดเงิน", description: expect.any(String) },
  });
  // Not from our page.
  expect(await addTyped(crypto.randomUUID(), START, new FormData())).toMatchObject({
    fields: { total: expect.any(String), direction: expect.any(String), docDate: expect.any(String) },
  });
  expect(await addTyped("x", START, form())).toMatchObject({ problem: expect.any(String) });
  expect(await entries()).toEqual([]);
});

test("a suspended or closed account adds nothing, a stranger is sent to the login", async () => {
  await db.update(schema.users).set({ status: "suspended" }).where(eq(schema.users.id, shop.userId));
  expect(await addTyped(crypto.randomUUID(), START, form())).toMatchObject({ problem: expect.stringContaining("ระงับ") });
  await db.update(schema.users).set({ status: "active" }).where(eq(schema.users.id, shop.userId));
  await db.update(schema.businesses).set({ deleteAfter: new Date("2099-01-04T17:00:00Z") }).where(eq(schema.businesses.id, shop.businessId));
  expect(await addTyped(crypto.randomUUID(), START, form())).toMatchObject({ problem: expect.stringContaining("5 ม.ค. 2642") });
  await db.update(schema.businesses).set({ deleteAfter: null });
  cookie = undefined;
  await expect(addTyped(crypto.randomUUID(), START, form())).rejects.toThrow("goes to /login?next=%2Fapp%2Fentries%2Fnew");
  expect(await entries()).toEqual([]);
});
