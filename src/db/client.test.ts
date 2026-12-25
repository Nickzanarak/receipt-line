import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { databaseUrl, getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { type Db, withScope } from "@/db/scope";
import { serve } from "../../scripts/db/serve";
import { addBusiness, createTestDb } from "../../tests/helpers/db";

test("only development falls back to the local database", () => {
  expect(databaseUrl({ NODE_ENV: "development" })).toContain("127.0.0.1");
  expect(databaseUrl({ NODE_ENV: "development", DATABASE_URL: "postgres://x" })).toBe("postgres://x");
  expect(() => databaseUrl({ NODE_ENV: "production" })).toThrow("DATABASE_URL");
});

describe("over real connections", () => {
  const people: string[] = [];
  let db: Db;
  let stop: () => Promise<void>;

  beforeAll(async () => {
    const embedded = await createTestDb();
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
});
