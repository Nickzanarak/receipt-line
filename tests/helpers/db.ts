import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";

export type TestDb = PgliteDatabase<typeof schema> & { $client: PGlite };

// Supabase's own roles, and its habit of opening every new table in "public" to
// its public API. Migrations run there as a role that is not a superuser.
const LIKE_SUPABASE = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create role migrator createrole bypassrls;
  grant create on database postgres to migrator;
  alter schema public owner to migrator;
  alter default privileges for role migrator in schema public
    grant all on tables to anon, authenticated, service_role;
  set role migrator;
`;

/** An empty database in memory with every migration applied. */
export async function createTestDb(): Promise<TestDb> {
  const db = drizzle(await PGlite.create(), { schema, casing: "snake_case" });
  await db.$client.exec(LIKE_SUPABASE);
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await db.$client.exec("reset role");
  return db;
}

export interface TestBusiness {
  userId: string;
  businessId: string;
  expenseCategoryId: string;
  incomeCategoryId: string;
}

/** A business with its owner and one category of each kind. */
export async function addBusiness(db: TestDb, name = "ร้านทดสอบ"): Promise<TestBusiness> {
  const [user] = await db.insert(schema.users).values({ name: "สมชาย ใจดี" }).returning();
  const [business] = await db.insert(schema.businesses).values({ name }).returning();
  const businessId = business.id;
  await db.insert(schema.memberships).values({ businessId, userId: user.id, role: "owner" });
  const [expense, income] = await db
    .insert(schema.categories)
    .values([
      { businessId, direction: "expense", name: "อื่นๆ", position: 0 },
      { businessId, direction: "income", name: "อื่นๆ", position: 0 },
    ])
    .returning();
  return {
    userId: user.id,
    businessId,
    expenseCategoryId: expense.id,
    incomeCategoryId: income.id,
  };
}

/** A business with a row in every table that can hold one. */
export async function addFullBusiness(db: TestDb, key: string): Promise<TestBusiness> {
  const business = await addBusiness(db, key);
  const { businessId, userId } = business;
  const channel = "line";
  await db.insert(schema.userIdentities).values({ channel, externalId: `${key}-user`, userId });
  await db.insert(schema.consents).values({ userId, document: "privacy", version: "1" });
  const [file] = await db
    .insert(schema.files)
    .values({
      businessId,
      storagePath: `${businessId}/1.jpg`,
      sha256: "a".repeat(64),
      mediaType: "image/jpeg",
      sizeBytes: 1000,
    })
    .returning();
  const { id: transactionId } = await addTransaction(db, business, {
    fileId: file.id,
    createdBy: userId,
  });
  await db.insert(schema.monthlyEntries).values({
    businessId, direction: "expense", description: "ค่าเช่า", categoryId: business.expenseCategoryId, total: 800000,
    day: 5, nextDate: "2099-01-05", sourceMessageId: `${key}-monthly`, createdBy: userId,
  });
  await db
    .insert(schema.channelMessages)
    .values({ channel, externalId: `${key}-card`, businessId, transactionId });
  await db
    .insert(schema.auditLog)
    .values({ businessId, userId, transactionId, action: "edit", changes: {} });
  await db
    .insert(schema.inboundEvents)
    .values({ channel, externalId: `${key}-event`, businessId, senderId: `${key}-user` });
  await db
    .insert(schema.invites)
    .values({ code: `${key}-code`, businessId, usedAt: new Date("2026-12-24T03:00:00Z") });
  await db.insert(schema.aiUsage).values({
    businessId,
    model: `${key}-model`,
    inputTokens: 7000,
    outputTokens: 260,
    costUsd: 0.00083,
    ms: 2900,
    outcome: "saved",
  });
  return business;
}

let messages = 0;

/** A valid expense of 65 baht, typed in LINE. */
export function typedExpense(business: TestBusiness): typeof schema.transactions.$inferInsert {
  return {
    businessId: business.businessId,
    status: "saved",
    direction: "expense",
    docDate: "2026-12-24",
    description: "กาแฟ",
    categoryId: business.expenseCategoryId,
    total: 6500,
    sourceChannel: "line",
    sourceMessageId: `message-${++messages}`,
  };
}

export async function addTransaction(
  db: TestDb,
  business: TestBusiness,
  change: Partial<typeof schema.transactions.$inferInsert> = {},
) {
  const [row] = await db
    .insert(schema.transactions)
    .values({ ...typedExpense(business), ...change })
    .returning();
  return row;
}
