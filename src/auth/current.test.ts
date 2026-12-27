import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type Session, sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { addBusiness, createTestDb, type TestBusiness } from "../../tests/helpers/db";

const db = await createTestDb();
let cookie: string | undefined;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
// Like the real one, it never returns.
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`);
  },
}));
const { requireActor, requireNewcomer } = await import("@/auth/current");

const identity = { channel: "line" as const, externalId: "new", name: "มาลี" };
const come = async (session: Session) => {
  cookie = (await sessionCookie(session)).value;
};
let shop: TestBusiness;
beforeAll(async () => {
  shop = await addBusiness(db, "shop");
});
beforeEach(() => {
  cookie = undefined;
});

describe("a page for customers", () => {
  test("opens for a customer", async () => {
    await come({ userId: shop.userId });
    expect(await requireActor()).toMatchObject({ businessId: shop.businessId, suspended: false });
  });

  test("opens for a suspended customer, who may still look", async () => {
    await come({ userId: shop.userId });
    const setStatus = (status: "active" | "suspended") =>
      db.update(schema.users).set({ status }).where(eq(schema.users.id, shop.userId));
    await setStatus("suspended");
    expect(await requireActor()).toMatchObject({ suspended: true });
    await setStatus("active");
  });

  test("sends everybody else away", async () => {
    await expect(requireActor()).rejects.toThrow("goes to /login");
    cookie = "made up";
    await expect(requireActor()).rejects.toThrow("goes to /login");
    // Their account was removed, and the cookie still lives for weeks.
    await come({ userId: crypto.randomUUID() });
    await expect(requireActor()).rejects.toThrow("goes to /login");
    await come({ identity });
    await expect(requireActor()).rejects.toThrow("goes to /sign-up");
  });

  test("comes back after the login, but only to our own site", async () => {
    const page = "/app/entries/1?month=2026-12&q=%E0%B8%9C";
    await expect(requireActor(page)).rejects.toThrow(`goes to /login?${new URLSearchParams({ next: page })}`);
    await expect(requireActor("//evil.example")).rejects.toThrow(/goes to \/login$/);
  });
});

describe("a page for signing up", () => {
  test("opens for somebody whom LINE knows and we do not", async () => {
    await come({ identity });
    expect(await requireNewcomer()).toEqual(identity);
  });

  test("sends everybody else away", async () => {
    await expect(requireNewcomer()).rejects.toThrow("goes to /login");
    await come({ userId: shop.userId });
    await expect(requireNewcomer()).rejects.toThrow("goes to /app");
  });
});
