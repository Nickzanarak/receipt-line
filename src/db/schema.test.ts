import { readFile } from "node:fs/promises";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import { checkBill } from "@/bill/check-bill";
import * as schema from "@/db/schema";
import { SAMPLE_CONTEXT, sampleBills } from "../../scripts/bills/sample-bills";
import {
  addBusiness,
  addTransaction,
  createTestDb,
  type TestBusiness,
  type TestDb,
  typedExpense,
} from "../../tests/helpers/db";

const DUPLICATE = "23505";
const MISSING_REFERENCE = "23503";
const RULE_BROKEN = "23514";

let db: TestDb;
let own: TestBusiness;
let other: TestBusiness;

beforeAll(async () => {
  db = await createTestDb();
  own = await addBusiness(db, "ร้านของเรา");
  other = await addBusiness(db, "ร้านคนอื่น");
});

/** The write must fail because of this rule and no other. */
async function expectRefused(write: PromiseLike<unknown>, code: string, constraint: string) {
  const error = await Promise.resolve(write).then(
    () => null,
    (e: { cause?: unknown }) => e.cause,
  );
  expect(error).toMatchObject({ code, constraint });
}

const tableNames = async (withColumn?: string) => {
  const { rows } = await db.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables t
    where table_schema = 'public' and (${withColumn ?? null}::text is null or exists (
      select from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = t.table_name
        and c.column_name = ${withColumn ?? null}))
    order by table_name`);
  return rows.map((row) => row.table_name);
};

const addFile = async ({ businessId }: TestBusiness, storagePath: string) => {
  const [file] = await db
    .insert(schema.files)
    .values({
      businessId,
      storagePath,
      sha256: "a".repeat(64),
      mediaType: "image/jpeg",
      sizeBytes: 1000,
    })
    .returning();
  return file.id;
};

describe("a new database", () => {
  test("has all tables", async () => {
    expect(await tableNames()).toEqual([
      "ai_usage",
      "audit_log",
      "businesses",
      "categories",
      "channel_messages",
      "consents",
      "files",
      "inbound_events",
      "invites",
      "memberships",
      "transactions",
      "user_identities",
      "users",
    ]);
  });

  test("marks every table with the business it belongs to, except those about a person", async () => {
    const marked = await tableNames("business_id");
    const unmarked = (await tableNames()).filter((name) => !marked.includes(name));
    expect(unmarked).toEqual(["businesses", "consents", "user_identities", "users"]);
  });

  test("is what the schema describes: no migration was forgotten", async () => {
    const folder = "src/db/migrations/meta";
    const { entries } = JSON.parse(await readFile(`${folder}/_journal.json`, "utf8"));
    const last = String(entries.at(-1).idx).padStart(4, "0");
    const snapshot = JSON.parse(await readFile(`${folder}/${last}_snapshot.json`, "utf8"));
    expect(await generateMigration(snapshot, generateDrizzleJson(schema, snapshot.id, undefined, "snake_case"))).toEqual([]);
  });
});

describe("money", () => {
  test("is kept as exact baht with two decimals", async () => {
    const { id } = await addTransaction(db, own, { total: 128450, vat: 29 });
    const { rows } = await db.execute(
      sql`select total::text, vat::text from transactions where id = ${id}`,
    );
    expect(rows).toEqual([{ total: "1284.50", vat: "0.29" }]);
  });

  test.each([0, 5, -5, -128450, Number.MAX_SAFE_INTEGER])("%i satang comes back", async (total) => {
    expect((await addTransaction(db, own, { total })).total).toBe(total);
  });

  test.each([0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])("%d is not satang", async (total) => {
    await expect(addTransaction(db, own, { total })).rejects.toThrow("satang");
  });
});

test("whatever checkBill returns can be stored and comes back the same", async () => {
  const bills = sampleBills()
    .filter(({ label }) => label.expect === "bill")
    .map(({ raw }) => checkBill(raw, SAMPLE_CONTEXT));
  expect(bills).toHaveLength(56);
  for (const { category, ...bill } of bills) {
    expect(category).not.toBe("");
    const categoryId = bill.direction === "income" ? own.incomeCategoryId : own.expenseCategoryId;
    expect(await addTransaction(db, own, { ...bill, categoryId })).toMatchObject(bill);
  }
});

describe("one message", () => {
  test("can hold two items, but each is stored once", async () => {
    const coffee = { ...typedExpense(own), sourceMessageId: "coffee-and-taxi", sourceItem: 0 };
    await db.insert(schema.transactions).values([coffee, { ...coffee, sourceItem: 1 }]);
    await expectRefused(
      db.insert(schema.transactions).values(coffee),
      DUPLICATE,
      "transactions_source_unique",
    );
  });

  test("does not get in the way of another business", async () => {
    await addTransaction(db, own, { sourceMessageId: "same-id" });
    await addTransaction(db, other, { sourceMessageId: "same-id" });
  });

  test("from LINE is worked on once", async () => {
    const event = { channel: "line", externalId: "event-1", payload: {} } as const;
    await db.insert(schema.inboundEvents).values(event);
    await expectRefused(
      db.insert(schema.inboundEvents).values(event),
      DUPLICATE,
      "inbound_events_external_unique",
    );
  });
});

describe("nothing points into another business", () => {
  test("category", async () => {
    await expectRefused(
      addTransaction(db, own, { categoryId: other.expenseCategoryId }),
      MISSING_REFERENCE,
      "transactions_category_fk",
    );
  });

  test("file", async () => {
    const fileId = await addFile(other, "other/1.jpg");
    await expectRefused(addTransaction(db, own, { fileId }), MISSING_REFERENCE, "transactions_file_fk");
    await addTransaction(db, other, { fileId });
  });

  test("card and history", async () => {
    const { id: transactionId } = await addTransaction(db, other);
    const { businessId } = own;
    await expectRefused(
      db
        .insert(schema.channelMessages)
        .values({ channel: "line", externalId: "card-1", businessId, transactionId }),
      MISSING_REFERENCE,
      "channel_messages_transaction_fk",
    );
    await expectRefused(
      db.insert(schema.auditLog).values({ businessId, transactionId, action: "edit", changes: {} }),
      MISSING_REFERENCE,
      "audit_log_transaction_fk",
    );
  });
});

test("money out cannot have a category for money in", async () => {
  await expectRefused(
    addTransaction(db, own, { direction: "expense", categoryId: own.incomeCategoryId }),
    MISSING_REFERENCE,
    "transactions_category_fk",
  );
});

test.each([
  ["saved", null],
  ["needs_review", null],
  ["incomplete", 6500],
] as const)("an entry cannot be %s with total %s", async (status, total) => {
  await expectRefused(
    addTransaction(db, own, { status, total }),
    RULE_BROKEN,
    "transactions_incomplete_without_total",
  );
});

describe("accounts", () => {
  test("a LINE account belongs to one person", async () => {
    const identity = { channel: "line", externalId: "U1" } as const;
    await db.insert(schema.userIdentities).values({ ...identity, userId: own.userId });
    await expectRefused(
      db.insert(schema.userIdentities).values({ ...identity, userId: other.userId }),
      DUPLICATE,
      "user_identities_pk",
    );
  });

  test("the web is not something to log in with", async () => {
    await expectRefused(
      db
        .insert(schema.userIdentities)
        .values({ channel: "web", externalId: "U2", userId: own.userId }),
      RULE_BROKEN,
      "user_identities_not_web",
    );
  });

  test("a person has one business for now", async () => {
    await expectRefused(
      db
        .insert(schema.memberships)
        .values({ userId: own.userId, businessId: other.businessId, role: "owner" }),
      DUPLICATE,
      "memberships_one_per_user",
    );
  });

  test.each(["123", "010556100000x", "01055610000031"])("%s is not a tax ID", async (taxId) => {
    await expectRefused(
      db.insert(schema.businesses).values({ name: "ร้าน", taxId }),
      RULE_BROKEN,
      "businesses_tax_id_digits",
    );
  });
});

describe("invites", () => {
  const usedAt = new Date("2026-12-24T03:00:00Z");

  test("a code exists once and opens one business", async () => {
    const { businessId } = own;
    await db.insert(schema.invites).values({ code: "CODE1", businessId, usedAt });
    await expectRefused(
      db.insert(schema.invites).values({ code: "CODE1" }),
      DUPLICATE,
      "invites_code_unique",
    );
    await expectRefused(
      db.insert(schema.invites).values({ code: "CODE2", businessId, usedAt }),
      DUPLICATE,
      "invites_business_unique",
    );
  });

  test("many people can wait without a code, each once", async () => {
    await db.insert(schema.invites).values([{ name: "ก", userId: own.userId }, { name: "ข" }]);
    await expectRefused(
      db.insert(schema.invites).values({ name: "ก", userId: own.userId }),
      DUPLICATE,
      "invites_user_unique",
    );
  });

  test("cannot be used without a code, or open a business while still unused", async () => {
    await expectRefused(
      db.insert(schema.invites).values({ usedAt }),
      RULE_BROKEN,
      "invites_used_needs_code",
    );
    await expectRefused(
      db.insert(schema.invites).values({ code: "CODE3", businessId: other.businessId }),
      RULE_BROKEN,
      "invites_business_needs_used",
    );
  });
});

test("deleting a business leaves nothing of it behind, except what it cost us", async () => {
  const gone = await addBusiness(db, "ร้านที่เลิกใช้");
  const { businessId, userId } = gone;
  const fileId = await addFile(gone, "gone/1.jpg");
  const { id: transactionId } = await addTransaction(db, gone, { fileId, createdBy: userId });
  await db
    .insert(schema.channelMessages)
    .values({ channel: "line", externalId: "gone-card", businessId, transactionId });
  await db
    .insert(schema.auditLog)
    .values({ businessId, userId, transactionId, action: "edit", changes: {} });
  await db
    .insert(schema.inboundEvents)
    .values({ channel: "line", externalId: "gone-event", businessId, payload: {} });
  await db
    .insert(schema.invites)
    .values({ code: "GONE", businessId, usedAt: new Date("2026-12-24T03:00:00Z") });
  await db.insert(schema.aiUsage).values({
    businessId,
    model: "gone-model",
    inputTokens: 7000,
    outputTokens: 260,
    costUsd: 0.00083,
    ms: 2900,
    outcome: "saved",
  });
  const tables = await tableNames("business_id");
  const left = async () => {
    const counts: Record<string, number> = {};
    for (const table of tables) {
      const { rows } = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table)} where business_id = ${businessId}`,
      );
      counts[table] = rows[0].n;
    }
    return counts;
  };
  // Every table has a row first. Otherwise a table without a rule goes unnoticed.
  expect(Object.entries(await left()).filter(([, n]) => n === 0)).toEqual([]);

  await db.delete(schema.businesses).where(eq(schema.businesses.id, businessId));

  expect(Object.entries(await left()).filter(([, n]) => n > 0)).toEqual([]);
  const [usage] = await db
    .select()
    .from(schema.aiUsage)
    .where(eq(schema.aiUsage.model, "gone-model"));
  expect(usage).toMatchObject({ businessId: null, costUsd: 0.00083 });
  const [invite] = await db.select().from(schema.invites).where(eq(schema.invites.code, "GONE"));
  expect(invite).toMatchObject({ businessId: null, usedAt: expect.any(Date) });
});

test("deleting an entry for good takes its card and its history along", async () => {
  const { businessId } = own;
  const { id: transactionId } = await addTransaction(db, own);
  await db
    .insert(schema.channelMessages)
    .values({ channel: "line", externalId: "old-card", businessId, transactionId });
  await db
    .insert(schema.auditLog)
    .values({ businessId, transactionId, action: "edit", changes: {} });

  await db.delete(schema.transactions).where(eq(schema.transactions.id, transactionId));

  for (const table of [schema.channelMessages, schema.auditLog]) {
    expect(await db.$count(table, eq(table.transactionId, transactionId))).toBe(0);
  }
});

test("deleting a person keeps the bills they entered", async () => {
  const { userId, ...business } = await addBusiness(db);
  const { id } = await addTransaction(db, { userId, ...business }, { createdBy: userId });
  await db.delete(schema.users).where(eq(schema.users.id, userId));
  const [row] = await db.select().from(schema.transactions).where(eq(schema.transactions.id, id));
  expect(row.createdBy).toBeNull();
});
