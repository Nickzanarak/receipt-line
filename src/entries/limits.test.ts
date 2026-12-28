import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { aiUsage, businesses, serviceSettings } from "@/db/schema";
import { withScope } from "@/db/scope";
import { billLimits } from "@/entries/limits";
import { startOfDay, todayInBangkok } from "@/lib/thai-date";
import { addBusiness, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "ร้านมาลี");
const other = await addBusiness(db, "ร้านคนอื่น");
beforeEach(() => db.delete(aiUsage));

/** Half past midnight on New Year's Day in Thailand, still 2026 in UTC. */
const NOW = new Date("2026-12-31T17:30:00Z");
const use = (outcome: string, at: string, count = 1, businessId = shop.businessId) =>
  db.insert(aiUsage).values(
    Array.from({ length: count }, () => ({
      businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1, outcome, createdAt: new Date(at),
    })),
  );
const limits = () => withScope(db, { userId: shop.userId }, (tx) => billLimits(tx, shop.businessId, NOW));

test("a new month begins at midnight in Thailand", async () => {
  await use("saved", "2026-12-31T16:59:59Z", 100);
  expect(await limits()).toEqual({ quota: 100, used: 0, reached: null });
  await use("saved", "2026-12-31T17:00:00Z", 99);
  expect(await limits()).toEqual({ quota: 100, used: 99, reached: null });
  await use("saved", "2026-12-31T17:29:00Z");
  expect(await limits()).toEqual({ quota: 100, used: 100, reached: "quota" });
});

test("only bills that were saved with an amount count, and only one's own", async () => {
  for (const outcome of ["incomplete", "not_financial", "duplicate", "note", "note_unclear"]) {
    await use(outcome, "2026-12-31T17:10:00Z", 3);
  }
  await use("saved", "2026-12-31T17:10:00Z", 100, other.businessId);
  expect(await limits()).toMatchObject({ used: 0, reached: null });
});

test("a quota can be larger, or nothing", async () => {
  await use("saved", "2026-12-31T17:10:00Z", 100);
  await db.update(businesses).set({ monthlyQuota: 300 });
  expect(await limits()).toEqual({ quota: 300, used: 100, reached: null });
  await db.update(businesses).set({ monthlyQuota: 0 });
  expect(await limits()).toMatchObject({ reached: "quota" });
  await db.update(businesses).set({ monthlyQuota: 100 });
});

test("20 reads a day that gave no entry are enough, typed text aside", async () => {
  await use("not_financial", "2026-12-31T16:00:00Z", 20);
  await use("note_unclear", "2026-12-31T17:10:00Z", 20);
  expect(await limits()).toMatchObject({ reached: null });
  await use("not_financial", "2026-12-31T17:10:00Z", 10);
  await use("duplicate", "2026-12-31T17:10:00Z", 9);
  expect(await limits()).toMatchObject({ reached: null });
  await use("ai_could_not_read", "2026-12-31T17:10:00Z");
  expect(await limits()).toMatchObject({ reached: "useless" });
});

test("an outage of the AI is not the fault of the person", async () => {
  await use("ai_unavailable", "2026-12-31T17:10:00Z", 25);
  expect(await limits()).toMatchObject({ reached: null });
});

describe("the budget for the AI of a day", () => {
  const spend = (costUsd: number, createdAt = new Date()) =>
    db.insert(aiUsage).values({
      businessId: other.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd, ms: 1, outcome: "saved", createdAt,
    });
  const reached = async () => (await withScope(db, { userId: shop.userId }, (tx) => billLimits(tx, shop.businessId))).reached;
  const setBudget = (aiBudgetUsd: number) => db.update(serviceSettings).set({ aiBudgetUsd });
  afterEach(() => setBudget(1));

  test("is one for all customers, and begins anew at midnight in Thailand", async () => {
    // Both sides of midnight, so that at any hour a day of another time zone is noticed.
    const midnight = startOfDay(todayInBangkok()).getTime();
    await spend(5, new Date(midnight - 1000));
    await spend(0.999999, new Date(midnight));
    expect(await reached()).toBeNull();
    await spend(0.000001);
    expect(await reached()).toBe("budget");
    await setBudget(1.5);
    expect(await reached()).toBeNull();
  });

  test("of nothing stops the AI", async () => {
    await setBudget(0);
    expect(await reached()).toBe("budget");
  });
});
