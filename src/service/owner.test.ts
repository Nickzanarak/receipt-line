import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { signUp } from "@/accounts/sign-up";
import { aiUsage, auditLog, businesses, inboundEvents, invites, memberships, serviceSettings, userIdentities, users } from "@/db/schema";
import { type Scope, type Tx, withScope } from "@/db/scope";
import { billLimits } from "@/entries/limits";
import { nameOwner } from "@/service/name-owner";
import {
  aiCosts, budgetOf, changeCustomer, customersOf, forgetWaiting, giveInvite, isLate, isServiceOwner, lastBackup, openInvites, setBudget, stuckWork, takeBackInvite,
} from "@/service/owner";
import { addBusiness, addFullBusiness, addTransaction, createTestDb, type TestBusiness } from "../../tests/helpers/db";

const db = await createTestDb();
let owner: TestBusiness;
let shop: TestBusiness;
beforeAll(async () => {
  owner = await addBusiness(db, "ร้านเจ้าของระบบ");
  await db.insert(userIdentities).values({ channel: "line", externalId: "U-owner", userId: owner.userId });
  await nameOwner(db);
  shop = await addFullBusiness(db, "shop");
});
beforeEach(() => db.delete(invites));

const asOwner = <T>(run: (tx: Tx) => Promise<T>) => withScope(db, { userId: owner.userId }, run);
const shopNow = async () => (await db.select().from(businesses).where(eq(businesses.id, shop.businessId)))[0];

describe("anybody else", () => {
  const others = (): [string, Scope][] => [
    ["a customer", { userId: shop.userId }],
    ["a job for one business", { businessId: owner.businessId }],
    ["the queue", { queue: true }],
    ["the owner before logging in", { identity: { channel: "line", externalId: "U-owner" } }],
  ];

  test("is told nothing", async () => {
    await db.insert(invites).values({ code: "SECRETCODE" });
    await db.insert(inboundEvents).values({ channel: "line", externalId: "broken", status: "failed" });
    for (const [who, scope] of others()) {
      const seen = await withScope(db, scope, async (tx) => [
        await isServiceOwner(tx), await customersOf(tx), await aiCosts(tx), await stuckWork(tx), await openInvites(tx), await budgetOf(tx), await lastBackup(tx),
      ]);
      expect(seen, who).toEqual([false, [], [], [], [], null, null]);
    }
  });

  test("changes nothing", async () => {
    const [invite] = await db.insert(invites).values({ code: "SECRETCODE" }).returning();
    const before = await shopNow();
    for (const [who, scope] of others()) {
      const changes: ((tx: Tx) => Promise<unknown>)[] = [
        (tx) => changeCustomer(tx, shop.businessId, { quota: 9999 }),
        (tx) => giveInvite(tx),
        (tx) => takeBackInvite(tx, invite.id),
        (tx) => forgetWaiting(tx, invite.id),
        (tx) => setBudget(tx, 500),
      ];
      for (const change of changes) {
        await expect(withScope(db, scope, change), who).rejects.toMatchObject({ code: "42501" });
      }
    }
    expect(await shopNow()).toEqual(before);
    expect(await db.$count(invites)).toBe(1);
    expect((await db.select().from(serviceSettings))[0].aiBudgetUsd).toBe(1);
  });
});

describe("the customers", () => {
  test("come with what they use, by the same count as their own limits, and nothing out of a bill", async () => {
    await addTransaction(db, shop, { description: "ความลับ", vendorName: "ร้านลับ" });
    const [found] = (await asOwner(customersOf)).filter(({ id }) => id === shop.businessId);
    const { used, quota } = await withScope(db, { userId: shop.userId }, (tx) => billLimits(tx, shop.businessId));
    expect(found).toEqual({
      id: shop.businessId, name: "shop", status: "active", closesOn: null, quota, used,
      createdAt: expect.any(Date), lastEntryAt: expect.any(Date),
    });
    expect(used).toBe(1);
  });

  test("get another quota, which is noted in their history", async () => {
    await db.delete(auditLog);
    expect(await asOwner((tx) => changeCustomer(tx, shop.businessId, { quota: 300 }))).toBe(true);
    expect(await asOwner((tx) => changeCustomer(tx, shop.businessId, { quota: 300 }))).toBe(true);
    expect(await shopNow()).toMatchObject({ monthlyQuota: 300, status: "active" });
    expect(await db.select().from(auditLog)).toMatchObject([
      { businessId: shop.businessId, userId: null, action: "changed_by_service", changes: { monthlyQuota: { from: 100, to: 300 } } },
    ]);
  });

  test("can be suspended, which stops new entries at once, and let in again", async () => {
    const add = () =>
      withScope(db, { businessId: shop.businessId }, (tx) => addTransaction(tx as never, shop)).then(() => "added", (e) => e.code);
    await asOwner((tx) => changeCustomer(tx, shop.businessId, { status: "suspended" }));
    expect(await add()).toBe("42501");
    await asOwner((tx) => changeCustomer(tx, shop.businessId, { status: "active" }));
    expect(await add()).toBe("added");
  });

  test("that are not there cannot be changed", async () => {
    expect(await asOwner((tx) => changeCustomer(tx, crypto.randomUUID(), { quota: 1 }))).toBe(false);
  });
});

test("costs are added up by day, model and outcome, also those of customers who have left", async () => {
  await db.delete(aiUsage);
  const use = { model: "gpt-6-luna", inputTokens: 1, outputTokens: 1, ms: 1, outcome: "saved" };
  await db.insert(aiUsage).values([
    { ...use, businessId: shop.businessId, costUsd: 0.001 },
    { ...use, businessId: null, costUsd: 0.002 },
    { ...use, businessId: null, costUsd: 9, createdAt: new Date("2026-01-15") },
  ]);
  const [row, ...rest] = await asOwner(aiCosts);
  expect(rest).toEqual([]);
  expect(row).toMatchObject({ model: "gpt-6-luna", outcome: "saved", calls: 2 });
  expect(row.costUsd).toBeCloseTo(0.003, 6);
  const budget = await asOwner(budgetOf);
  expect(budget).toMatchObject({ budget: 1 });
  expect(budget!.spent).toBeCloseTo(0.003, 6);
});

test("the budget can be changed, but not to less than nothing", async () => {
  await asOwner((tx) => setBudget(tx, 2.5));
  expect(await asOwner(budgetOf)).toMatchObject({ budget: 2.5 });
  await expect(asOwner((tx) => setBudget(tx, -1))).rejects.toMatchObject({ code: "23514" });
  await asOwner((tx) => setBudget(tx, 1));
});

test("work that failed or waits is shown without what the message said", async () => {
  await db.delete(inboundEvents);
  const event = { channel: "line" as const, senderId: "shop-user" };
  const payload = { kind: "text", text: "ความลับ 500", sender: "shop-user" } as never;
  const longAgo = new Date(Date.now() - 20 * 60_000);
  await db.insert(inboundEvents).values([
    { ...event, externalId: "1", status: "failed", lastError: "worker_died", attempts: 4, payload },
    { ...event, externalId: "2", status: "pending", createdAt: longAgo, payload },
    { ...event, externalId: "3", status: "pending", payload },
    { ...event, externalId: "4", status: "done", createdAt: longAgo },
  ]);
  const found = await asOwner(stuckWork);
  expect(found.map((work) => ({ ...work, id: "", createdAt: null }))).toEqual([
    { businessName: "shop", kind: "text", failed: true, error: "worker_died", attempts: 4, id: "", createdAt: null },
    { businessName: "shop", kind: "text", failed: false, error: null, attempts: 0, id: "", createdAt: null },
  ]);
  expect(JSON.stringify(found)).not.toContain("ความลับ");
});

describe("invite codes", () => {
  const identity = { channel: "line" as const, externalId: "U-waiting", name: "มาลี" };
  const waiting = async () => {
    await db.delete(userIdentities).where(eq(userIdentities.externalId, "U-waiting"));
    const [person] = await db.insert(users).values({ name: "มาลี" }).returning();
    await db.insert(userIdentities).values({ channel: "line", externalId: identity.externalId, userId: person.id });
    return (await db.insert(invites).values({ name: "มาลี", contact: "081-234-5678", userId: person.id }).returning())[0];
  };
  const join = (code: string) =>
    signUp(db, identity, { code, name: "มาลี", businessName: "ร้านมาลี", businessType: "", vat: "no", taxId: "", ...POLICY_VERSIONS });

  test("a new one opens an account, and is gone from the list then", async () => {
    await waiting();
    const code = (await asOwner((tx) => giveInvite(tx)))!;
    expect(code).toMatch(/^[2-9A-Z]{5}-[2-9A-Z]{5}$/);
    expect((await asOwner(openInvites)).map((invite) => invite.code)).toContain(code);
    expect(await join(code)).toMatchObject({ ok: true });
    expect(await asOwner(openInvites)).toEqual([]);
    const [used] = await db.select().from(invites);
    expect(await asOwner((tx) => takeBackInvite(tx, used.id))).toBe(false);
  });

  test("somebody who waits gets one, however often the button is tapped", async () => {
    const { id } = await waiting();
    const code = await asOwner((tx) => giveInvite(tx, id));
    expect(code).not.toBeNull();
    expect(await asOwner((tx) => giveInvite(tx, id))).toBeNull();
    expect(await asOwner(openInvites)).toEqual([
      { id, code, isWaiting: true, name: "มาลี", contact: "081-234-5678", createdAt: expect.any(Date) },
    ]);
    expect(await join(code!)).toMatchObject({ ok: true });
    expect(await asOwner(openInvites)).toEqual([]);
  });

  test("one that was taken back opens nothing, and whoever waits goes on waiting", async () => {
    const { id } = await waiting();
    const codes = [(await asOwner((tx) => giveInvite(tx, id)))!, (await asOwner((tx) => giveInvite(tx)))!];
    for (const invite of await asOwner(openInvites)) expect(await asOwner((tx) => takeBackInvite(tx, invite.id))).toBe(true);
    for (const code of codes) expect(await join(code)).toMatchObject({ ok: false });
    expect(await asOwner(openInvites)).toMatchObject([{ id, code: null, isWaiting: true }]);
  });
});

describe("somebody on the waiting list who wants to be forgotten", () => {
  const person = async (used = false) => {
    const [{ id: userId }] = await db.insert(users).values({ name: "มาลี" }).returning();
    const [{ id }] = await db
      .insert(invites)
      .values({ name: "มาลี", contact: "081-234-5678", userId, ...(used && { code: "USEDCODE22", usedAt: new Date() }) })
      .returning();
    return { id, isThere: async () => (await db.$count(users, eq(users.id, userId))) + (await db.$count(invites, eq(invites.id, id))) };
  };

  test("is gone with name, contact and login, also with a code in hand", async () => {
    const first = await person();
    expect(await asOwner((tx) => forgetWaiting(tx, first.id))).toBe(true);
    expect(await first.isThere()).toBe(0);
    expect(await asOwner((tx) => forgetWaiting(tx, first.id))).toBe(false);
    const second = await person();
    await asOwner((tx) => giveInvite(tx, second.id));
    expect(await asOwner((tx) => forgetWaiting(tx, second.id))).toBe(true);
    expect(await second.isThere()).toBe(0);
  });

  test("stays when they are a customer by now, and so does a code for anybody", async () => {
    const customer = await person(true);
    expect(await asOwner((tx) => forgetWaiting(tx, customer.id))).toBe(false);
    expect(await customer.isThere()).toBe(2);
    const [open] = await db.insert(invites).values({ code: "ANYBODY222" }).returning();
    expect(await asOwner((tx) => forgetWaiting(tx, open.id))).toBe(false);
  });
});

test("the owner sees when the last backup was", async () => {
  expect(await asOwner(lastBackup)).toEqual({ at: null, problems: 0 });
  const at = new Date("2026-12-28T21:30:00Z");
  await db.update(serviceSettings).set({ backedUpAt: at, backupProblems: 2 });
  expect(await asOwner(lastBackup)).toEqual({ at, problems: 2 });
  const after = (hours: number) => new Date(at.getTime() + hours * 60 * 60 * 1000);
  expect(isLate({ at: null, problems: 0 })).toBe(true);
  expect(isLate({ at, problems: 0 }, after(47))).toBe(false);
  expect(isLate({ at, problems: 0 }, after(49))).toBe(true);
});

describe("naming the owner", () => {
  test("replaces the one before, and does not guess among several", async () => {
    await expect(nameOwner(db)).rejects.toThrow("LINE user ID");
    await expect(nameOwner(db, "U-nobody")).rejects.toThrow("ยังไม่ได้สมัคร");
    expect(await nameOwner(db, "shop-user")).toBe("shop");
    expect(await asOwner(isServiceOwner)).toBe(false);
    expect(await withScope(db, { userId: shop.userId }, isServiceOwner)).toBe(true);
    await nameOwner(db, "U-owner");
  });

  test("somebody who is only waiting cannot be the owner", async () => {
    const [person] = await db.insert(users).values({ name: "รอ" }).returning();
    await db.insert(userIdentities).values({ channel: "line", externalId: "U-only-waits", userId: person.id });
    expect(await db.$count(memberships, eq(memberships.userId, person.id))).toBe(0);
    await expect(nameOwner(db, "U-only-waits")).rejects.toThrow("ยังไม่ได้สมัคร");
  });
});
