import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { serviceSettings, users } from "@/db/schema";
import { rowsOf } from "@/db/scope";
import { addBusiness, addFullBusiness, addTransaction, createTestDb, type TestBusiness, type TestDb } from "../../tests/helpers/db";
import { packed, putBack, takeSnapshot, unpacked } from "./snapshot";

// Several databases are made in one test, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let db: TestDb;
let shop: TestBusiness;
beforeAll(async () => {
  db = await createTestDb();
  shop = await addFullBusiness(db, "shop");
  await addTransaction(db, shop, {
    description: `มะม่วง "น้ำดอกไม้"\n' \\ 🥭`,
    total: 123456789012,
    vat: 7,
    doubts: [{ field: "docNumber", why: "unclear" }] as never,
    createdAt: new Date("2026-12-24T03:04:05.678Z"),
  });
  await db.update(serviceSettings).set({ aiBudgetUsd: 2.5 });
  await db.execute(sql`insert into service_owners (channel, external_id) values ('line', 'shop-user')`);
  await db.execute(sql`insert into service_alerts (day, level, ai_budget_usd) values ('2026-12-28', 80, 2.5)`);
});

const tables = async (of: TestDb) =>
  rowsOf<{ name: string }>(await of.execute(sql`select tablename as name from pg_tables where schemaname = 'public' order by 1`)).map(({ name }) => name);
const everything = async (of: TestDb) => {
  const all: Record<string, unknown[]> = {};
  for (const name of await tables(of)) {
    all[name] = rowsOf(await of.execute(sql`select to_jsonb(t)::text as row from ${sql.identifier(name)} t order by 1`));
  }
  return all;
};

describe("a snapshot", () => {
  test("holds every table there is, and brings back every column of it", async () => {
    const before = await everything(db);
    // Otherwise this test would not notice a table that is left out.
    for (const [name, rows] of Object.entries(before)) expect(rows.length, name).toBeGreaterThan(0);
    const snapshot = unpacked(packed(await takeSnapshot(db)));
    const copy = await createTestDb();
    const count = await putBack(copy, snapshot);
    expect(await everything(copy)).toEqual(before);
    expect(count).toBe(Object.values(before).flat().length);
    // And the site works with it.
    await addTransaction(copy, shop);
  });

  test("is not put over a database that somebody uses", async () => {
    const snapshot = await takeSnapshot(db);
    const used = await createTestDb();
    await addBusiness(used, "somebody else");
    const before = await everything(used);
    await expect(putBack(used, snapshot)).rejects.toThrow("not empty");
    expect(await everything(used)).toEqual(before);
  });

  test("is not put into a database with other tables", async () => {
    const snapshot = await takeSnapshot(db);
    const copy = await createTestDb();
    await expect(putBack(copy, { ...snapshot, migrations: snapshot.migrations.slice(1) })).rejects.toThrow("migrations");
    expect(await copy.$count(users)).toBe(0);
  });

  test("comes back whole or not at all", async () => {
    const snapshot = await takeSnapshot(db);
    const copy = await createTestDb();
    const broken = { ...snapshot, tables: { ...snapshot.tables, transactions: ["{\"id\": null}"] } };
    await expect(putBack(copy, broken)).rejects.toThrow();
    expect(await copy.$count(users)).toBe(0);
    expect(await copy.$count(serviceSettings)).toBe(1);
  });

  test("of a login that may not see everything is refused, not half empty", async () => {
    // It may read every table, but the rules of the rows still hide some.
    await db.$client.exec(`create role half; grant usage on schema drizzle, public to half;
      grant select on all tables in schema drizzle, public to half`);
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`set local role half`);
        return takeSnapshot(tx as never);
      }),
    ).rejects.toThrow();
  });

  test("a damaged one is noticed", () => {
    const bytes = packed({ takenAt: "2026-12-28T21:30:00.000Z", migrations: [], tables: { users: ["{}"] } });
    expect(() => unpacked(bytes.slice(0, bytes.length - 12))).toThrow();
  });
});
