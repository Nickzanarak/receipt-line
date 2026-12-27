import { beforeEach, expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { openTicket } from "@/export/ticket";
import { addBusiness, createTestDb, typedExpense } from "../../../../../tests/helpers/db";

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
const { prepareDownload } = await import("@/app/app/entries/download/actions");

const shop = await addBusiness(db, "shop");
await db.insert(schema.transactions).values([
  { ...typedExpense(shop), docDate: "2026-11-30" },
  { ...typedExpense(shop), docDate: "2026-12-24" },
  { ...typedExpense(shop), docDate: "2026-12-25", deletedAt: new Date() },
]);
const START = { tries: 0, fields: {} };
const ask = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return prepareDownload(START, data);
};
const ticketOf = async (address = "") => openTicket(new URL(address, "https://web.example").searchParams.get("ticket") ?? "");
const dates = (from: string, to: string) => {
  const [fromYear, fromMonth, fromDay] = from.split("-");
  const [toYear, toMonth, toDay] = to.split("-");
  return { range: "dates", fromYear, fromMonth, fromDay, toYear, toMonth, toDay };
};

beforeEach(async () => {
  cookie = (await sessionCookie({ userId: shop.userId })).value;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T18:00:00Z").getTime() - 86_400_000 });
});

test.each([
  ["this-month", "2026-12-01", "2026-12-31", 1],
  ["last-month", "2026-11-01", "2026-11-30", 1],
  ["this-year", "2026-01-01", "2026-12-31", 2],
])("%s goes from %s to %s", async (range, from, to, count) => {
  const state = await ask({ range });
  expect(state).toMatchObject({ ready: { count } });
  expect(await ticketOf(state.ready?.address)).toEqual({ userId: shop.userId, what: { file: "excel", from, to } });
});

test("two dates, both of them included", async () => {
  expect(await ask(dates("2026-11-30", "2026-12-24"))).toMatchObject({ ready: { count: 2 } });
  expect(await ask(dates("2026-12-24", "2026-12-24"))).toMatchObject({ ready: { count: 1 } });
});

test("dates that make no sense say so, and stay in the form", async () => {
  expect(await ask(dates("2026-02-30", "2026-12-24"))).toMatchObject({ fields: { from: expect.any(String) }, values: { fromDay: "30" } });
  expect(await ask(dates("2026-12-24", "2026-12-23"))).toMatchObject({ fields: { to: expect.any(String) } });
  expect(await ask({ range: "x" })).toMatchObject({ problem: expect.any(String) });
});

test("nothing to download, and too much of it", async () => {
  expect((await ask(dates("2026-05-01", "2026-05-31"))).problem).toContain("ไม่มีรายการ");
  await db.insert(schema.transactions).values(Array.from({ length: 5001 }, () => ({ ...typedExpense(shop), docDate: "2020-01-01" })));
  await db.insert(schema.transactions).values(Array.from({ length: 5000 }, () => ({ ...typedExpense(shop), docDate: "2020-01-02" })));
  expect((await ask(dates("2020-01-01", "2020-01-02"))).problem).toContain("10,000");
}, 30_000);

test("a stranger goes to the login", async () => {
  cookie = undefined;
  await expect(ask({ range: "this-month" })).rejects.toThrow("goes to /login?next=%2Fapp%2Fentries%2Fdownload");
});
