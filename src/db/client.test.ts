import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { createInvite } from "@/accounts/invites";
import { joinWaitingList, signUp } from "@/accounts/sign-up";
import { findActor, sessionFor } from "@/auth/actor";
import { databaseUrl, getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { type Db, withScope } from "@/db/scope";
import { serve } from "../../scripts/db/serve";
import {
  addBusiness,
  addFullBusiness,
  createTestDb,
  type TestDb,
  typedExpense,
} from "../../tests/helpers/db";

test("only development falls back to the local database", () => {
  expect(databaseUrl({ NODE_ENV: "development" })).toContain("127.0.0.1");
  expect(databaseUrl({ NODE_ENV: "development", DATABASE_URL: "postgres://x" })).toBe("postgres://x");
  expect(() => databaseUrl({ NODE_ENV: "production" })).toThrow("DATABASE_URL");
});

describe("over real connections", () => {
  const people: string[] = [];
  let embedded: TestDb;
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    embedded = await createTestDb();
    for (let i = 0; i < 6; i++) people.push((await addBusiness(embedded, `shop-${i}`)).userId);
    const server = await serve(embedded.$client, 0);
    stop = server.stop;
    vi.stubEnv("DATABASE_URL", `postgres://postgres@${server.address}/postgres`);
    db = getDb();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await stop();
  });

  test("many people at once each get their own business", async () => {
    const seen = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        withScope(db, { userId: people[i % 6] }, (tx) =>
          tx.select({ name: schema.businesses.name }).from(schema.businesses),
        ),
      ),
    );
    expect(seen).toEqual(seen.map((_, i) => [{ name: `shop-${i % 6}` }]));
  });

  test("queries on different connections do not disturb each other", async () => {
    const seen = await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        const query = i % 2 ? sql`select ${i}::int as n` : sql`select ${i}::int as n, ${"b"}::text`;
        const [row] = (await db.execute(query)) as unknown as { n: number }[];
        return row.n;
      }),
    );
    expect(seen).toEqual(seen.map((_, i) => i));
  });

  // The driver used to look up our own types, such as a status, on another
  // connection. With every connection waiting for that, nobody got an answer.
  test("many people at once can read a column with a type of our own", async () => {
    const actors = await Promise.all(people.map((userId) => findActor(db, userId)));
    expect(actors.map((actor) => actor?.businessName)).toEqual(people.map((_, i) => `shop-${i}`));
  });

  test("somebody can wait, sign up with a double tap, and come in", async () => {
    const identity = { channel: "line" as const, externalId: "U1", name: "มาลี" };
    await joinWaitingList(db, identity, { name: "มาลี", contact: "081" });
    const code = await createInvite(db);
    const form = { code, name: "มาลี", businessName: "ร้านมาลี", vat: "yes", ...POLICY_VERSIONS };
    const [first, second] = await Promise.all([signUp(db, identity, form), signUp(db, identity, form)]);
    expect(first).toMatchObject({ ok: true });
    expect(second).toEqual(first);
    const session = await sessionFor(db, identity);
    if (!("userId" in session)) throw new Error("not signed up");
    expect(await findActor(db, session.userId)).toMatchObject({ businessName: "ร้านมาลี" });
  });

  test("every table reads the same as in the other tests, which use another driver", async () => {
    const business = await addFullBusiness(embedded, "full");
    await db.insert(schema.transactions).values(typedExpense(business));
    await db.insert(schema.serviceOwners).values({ channel: "line", externalId: "U-owner" });
    await db.insert(schema.serviceAlerts).values({ day: "2026-12-28", level: 80, aiBudgetUsd: 1.25 });
    const tables = Object.values(schema).filter((value) => is(value, PgTable)) as PgTable[];
    expect(tables).toHaveLength(16);
    for (const table of tables) {
      const rows = await embedded.select().from(table);
      expect(rows, getTableName(table)).not.toEqual([]);
      expect(await db.select().from(table), getTableName(table)).toEqual(rows);
    }
  });
});
