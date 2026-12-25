import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";

export type TestDb = PgliteDatabase<typeof schema> & { $client: PGlite };

/** An empty database in memory with every migration applied. */
export async function createTestDb(): Promise<TestDb> {
  const db = drizzle(await PGlite.create(), { schema, casing: "snake_case" });
  await migrate(db, { migrationsFolder: "src/db/migrations" });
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
