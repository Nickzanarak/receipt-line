import { inspect } from "node:util";
import { eq, sql, type SQL } from "drizzle-orm";
import { beforeAll, describe, expect, test } from "vitest";
import * as schema from "@/db/schema";
import { type Scope, type Tx, withScope } from "@/db/scope";
import {
  addFullBusiness,
  addTransaction,
  createTestDb,
  type TestBusiness,
  type TestDb,
  typedExpense,
} from "../../tests/helpers/db";

/** Used by Postgres both for a missing right and for a row the policies refuse. */
const NOT_ALLOWED = "42501";

const db: TestDb = await createTestDb();
let own: TestBusiness;
let other: TestBusiness;

beforeAll(async () => {
  own = await addFullBusiness(db, "own");
  other = await addFullBusiness(db, "other");
});

const query = async <T extends Record<string, unknown>>(
  on: { execute: TestDb["execute"] } | Tx,
  statement: SQL,
) => {
  const result = (await on.execute(statement)) as unknown as { rows: T[] };
  return result.rows;
};

// Read from the database, so that a table added later is tested without a change here.
const tables = await query<{ name: string; owner: string; id: boolean }>(
  db,
  sql`select t.table_name as name, bool_or(c.column_name = 'id') as id,
        case when bool_or(c.column_name = 'business_id') then 'business_id'
             when bool_or(c.column_name = 'user_id') then 'user_id' else 'id' end as owner
      from information_schema.tables t
      join information_schema.columns c using (table_schema, table_name)
      -- Those of the service belong to no customer. See "the tables of the service".
      where t.table_schema = 'public' and t.table_name not like 'service\\_%' group by 1 order by 1`,
);
const names = tables.map(({ name }) => name);

/** Rows of a table that belong to this business or its owner. */
const belongsTo = ({ name, owner }: (typeof tables)[number], who: TestBusiness) => {
  const id = owner === "user_id" || name === "users" ? who.userId : who.businessId;
  return sql`${sql.identifier(owner)} = ${id}`;
};

/** Of an error from withScope, or from a query of the test itself. */
const codeOf = (error: unknown) => {
  const { code, cause } = error as { code?: string; cause?: { code?: string } };
  return code ?? cause?.code;
};

/** The rows it touched, or the reason why the database refused. */
const attempt = (scope: Scope, statement: SQL) =>
  withScope(db, scope, (tx) => query(tx, statement)).catch((e: unknown) => codeOf(e) ?? String(e));

const scopes = () =>
  [
    ["a person", { userId: own.userId }],
    ["a job for one business", { businessId: own.businessId }],
    ["somebody logging in", { identity: { channel: "line", externalId: "own-user" } }],
  ] as [string, Scope][];

describe("another customer's rows", () => {
  test.each(tables)("in $name cannot be seen", async (table) => {
    const name = sql.identifier(table.name);
    // They are really there.
    expect(await query(db, sql`select 1 from ${name} where ${belongsTo(table, other)}`)).not.toEqual([]);
    for (const [who, scope] of scopes()) {
      const seen = await attempt(
        scope,
        sql`select 1 from ${name} where not coalesce(${belongsTo(table, own)}, false)`,
      );
      expect([[], NOT_ALLOWED], who).toContainEqual(seen);
    }
  });

  test.each(tables)("in $name cannot be changed or deleted", async (table) => {
    const name = sql.identifier(table.name);
    const theirs = belongsTo(table, other);
    const column = sql.identifier(table.owner);
    for (const [who, scope] of scopes()) {
      for (const statement of [
        sql`update ${name} set ${column} = ${column} where ${theirs} returning 1`,
        sql`delete from ${name} where ${theirs} returning 1`,
      ]) {
        expect([[], NOT_ALLOWED], who).toContainEqual(await attempt(scope, statement));
      }
    }
  });

  test.each(tables)("cannot be added to $name", async (table) => {
    const name = sql.identifier(table.name);
    const [{ row }] = await query<{ row: Record<string, unknown> }>(
      db,
      sql`select to_jsonb(t) as row from ${name} t where ${belongsTo(table, other)} limit 1`,
    );
    const copy = JSON.stringify(table.id ? { ...row, id: crypto.randomUUID() } : row);
    for (const [who, scope] of scopes()) {
      const result = await attempt(
        scope,
        sql`insert into ${name} select * from jsonb_populate_record(null::${name}, ${copy}::jsonb)`,
      );
      expect(result, who).toBe(NOT_ALLOWED);
    }
  });

  test("stay out of reach when our code asks for the wrong business", async () => {
    const rows = await withScope(db, { userId: own.userId }, (tx) =>
      tx.select().from(schema.transactions).where(eq(schema.transactions.businessId, other.businessId)),
    );
    expect(rows).toEqual([]);
  });

  test("cannot be made out of our own", async () => {
    const { id } = await addTransaction(db, own);
    const move = sql`update transactions set business_id = ${other.businessId},
      category_id = ${other.expenseCategoryId} where id = ${id}`;
    for (const [who, scope] of scopes()) {
      // Somebody logging in does not even see it.
      expect(await attempt(scope, move)).toEqual(who === "somebody logging in" ? [] : NOT_ALLOWED);
    }
  });
});

describe("our own rows", () => {
  const readable = async (scope: Scope) => {
    const found: string[] = [];
    for (const table of tables) {
      const rows = await attempt(scope, sql`select 1 from ${sql.identifier(table.name)}`);
      if (Array.isArray(rows) && rows.length > 0) found.push(table.name);
    }
    return found;
  };

  test("can be read by a person, except the work queue and the invite codes", async () => {
    const closed = ["inbound_events", "invites"];
    expect(await readable({ userId: own.userId })).toEqual(names.filter((n) => !closed.includes(n)));
  });

  test("can be read by a job, except what belongs to the person", async () => {
    const closed = ["consents", "inbound_events", "invites", "user_identities"];
    expect(await readable({ businessId: own.businessId })).toEqual(
      names.filter((n) => !closed.includes(n)),
    );
  });

  test("of somebody logging in are only their login", async () => {
    const scope: Scope = { identity: { channel: "line", externalId: "own-user" } };
    expect(await readable(scope)).toEqual(["user_identities"]);
    expect(await attempt(scope, sql`delete from user_identities`)).toBe(NOT_ALLOWED);
  });

  test.each(["a person", "a job for one business"])("can be added, changed and deleted by %s", async (who) => {
    const scope = Object.fromEntries(scopes())[who];
    const rows = await withScope(db, scope, async (tx) => {
      const { transactions } = schema;
      const [{ id }] = await tx.insert(transactions).values(typedExpense(own)).returning();
      await tx.update(transactions).set({ total: 7000 }).where(eq(transactions.id, id));
      return tx.delete(transactions).where(eq(transactions.id, id)).returning();
    });
    expect(rows).toMatchObject([{ total: 7000, businessId: own.businessId }]);
  });

  test("a customer cannot raise their own quota or lift a suspension", async () => {
    const scope = { userId: own.userId };
    const { businesses } = schema;
    const save = (values: Partial<typeof businesses.$inferInsert>) =>
      withScope(db, scope, (tx) => tx.update(businesses).set(values).returning({ id: businesses.id }));
    expect(await save({ vatRegistered: true })).toEqual([{ id: own.businessId }]);
    for (const values of [{ monthlyQuota: 1_000_000 }, { status: "active" }] as const) {
      await expect(save(values)).rejects.toMatchObject({ code: NOT_ALLOWED });
    }
  });

  test("a person sees the name of a colleague, but cannot change it or see their logins", async () => {
    const { users, memberships, userIdentities, consents } = schema;
    const [colleague] = await db.insert(users).values({ name: "colleague" }).returning();
    const userId = colleague.id;
    await db.insert(memberships).values({ userId, businessId: own.businessId, role: "owner" });
    await db.insert(userIdentities).values({ channel: "line", externalId: "colleague", userId });
    await db.insert(consents).values({ userId, document: "privacy", version: "1" });

    const rename = (id: string) =>
      withScope(db, { userId: own.userId }, (tx) =>
        tx.update(users).set({ name: "new" }).where(eq(users.id, id)).returning({ name: users.name }),
      );
    expect(await rename(own.userId)).toEqual([{ name: "new" }]);
    expect(await rename(userId)).toEqual([]);

    const seen = await withScope(db, { userId: own.userId }, async (tx) => ({
      names: (await tx.select().from(users)).map(({ name }) => name).sort(),
      logins: (await tx.select().from(userIdentities)).map((row) => row.userId),
      consents: (await tx.select().from(consents)).map((row) => row.userId),
    }));
    expect(seen).toEqual({
      names: ["colleague", "new"],
      logins: [own.userId],
      consents: [own.userId],
    });
    await db.delete(users).where(eq(users.id, userId));
  });

  test("history can be added to, but not rewritten", async () => {
    const scope = { userId: own.userId };
    expect(await attempt(scope, sql`update audit_log set action = 'x'`)).toBe(NOT_ALLOWED);
    expect(await attempt(scope, sql`delete from audit_log`)).toBe(NOT_ALLOWED);
  });
});

describe("without saying who is asking", () => {
  test.each(["", "00000000-0000-0000-0000-000000000000"])("ID %j finds nothing", async (id) => {
    for (const scope of [
      { userId: id },
      { businessId: id },
      { identity: { channel: "line" as const, externalId: id } },
    ]) {
      for (const name of names) {
        const rows = await attempt(scope, sql`select 1 from ${sql.identifier(name)}`);
        expect([[], NOT_ALLOWED], name).toContainEqual(rows);
      }
    }
  });

  test("the login of the app finds nothing", async () => {
    for (const name of names) {
      const rows = await db
        .transaction(async (tx) => {
          await tx.execute(sql`set local role app`);
          return query(tx, sql`select 1 from ${sql.identifier(name)}`);
        })
        .catch(codeOf);
      expect([[], NOT_ALLOWED], name).toContainEqual(rows);
    }
  });
});

describe("a scope", () => {
  const now = () =>
    query(
      db,
      sql`select current_user::text as role, coalesce(current_setting('app.user_id', true), '') as person,
            coalesce(current_setting('app.business_id', true), '') as business,
            coalesce(current_setting('app.identity_id', true), '') as identity`,
    );
  const nobody = [{ role: "postgres", person: "", business: "", identity: "" }];

  test("ends with its transaction, also after an error", async () => {
    for (const [, scope] of scopes()) {
      await withScope(db, scope, async () => {});
      expect(await now()).toEqual(nobody);
    }
    const bug = new Error("bug");
    await expect(
      withScope(db, { businessId: own.businessId }, () => Promise.reject(bug)),
    ).rejects.toBe(bug);
    expect(await now()).toEqual(nobody);
  });

  test("cannot be opened inside another one, which would then go on as somebody else", async () => {
    const nested = withScope(db, { userId: own.userId }, (tx) =>
      withScope(tx, { userId: other.userId }, async () => {}),
    );
    await expect(nested).rejects.toThrow("inside another");
  });
});

test.each(["service_owners", "service_settings", "service_alerts"])("the table %s is closed to everybody", async (name) => {
  for (const [who, scope] of [...scopes(), ["the queue", { queue: true }] as const]) {
    for (const statement of [
      sql`select 1 from ${sql.identifier(name)}`,
      sql`delete from ${sql.identifier(name)}`,
      sql`insert into ${sql.identifier(name)} default values`,
    ]) {
      expect(await attempt(scope, statement), who).toBe(NOT_ALLOWED);
    }
  }
});

describe("the database itself", () => {
  test("filters every table", async () => {
    const open = await query(
      db,
      sql`select relname from pg_class
          where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity`,
    );
    expect(open).toEqual([]);
  });

  test("gives the app a login that owns nothing and cannot skip the filters", async () => {
    const [role] = await query(
      db,
      sql`select rolsuper, rolbypassrls, rolcreaterole,
            (select count(*)::int from pg_class where relowner = r.oid) as owns
          from pg_roles r where rolname = 'app'`,
    );
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, owns: 0 });
  });

  test("is closed to Supabase's public API, also for tables made later", async () => {
    await db.execute(sql`set role migrator`);
    await db.execute(sql`create table made_later (id int)`);
    await db.execute(sql`reset role`);
    const rights = await query(
      db,
      sql`select grantee, table_name from information_schema.role_table_grants
          where grantee in ('anon', 'authenticated', 'service_role') and table_schema in ('public', 'private')`,
    );
    await db.execute(sql`drop table made_later`);
    expect(rights).toEqual([]);
  });

  test("does not let anybody else call its helper functions", async () => {
    const [{ allowed }] = await query(
      db,
      sql`select bool_or(has_function_privilege('anon', p.oid, 'execute')) as allowed
          from pg_proc p where pronamespace = 'private'::regnamespace`,
    );
    expect(allowed).toBe(false);
  });
});

describe("an error of the database", () => {
  const failure = (statement: SQL) =>
    withScope(db, { userId: own.userId }, (tx) => tx.execute(statement)).catch((e: unknown) => e);

  test("tells its kind, but not what the customer sent", async () => {
    // Drizzle repeats what we sent, and Postgres the row it could not save.
    const error = await failure(sql`insert into categories (business_id, direction, name, position)
      values (${own.businessId}, 'expense', ${"ความลับของมาลี"}, null)`);
    expect(error).toMatchObject({ name: "DatabaseError", code: "23502" });
    expect(inspect(error, { depth: null, showHidden: true })).not.toContain("ความลับ");
  });

  test("is not confused with one of our own", async () => {
    const mine = new Error("mine");
    await expect(withScope(db, { userId: own.userId }, () => Promise.reject(mine))).rejects.toBe(mine);
  });
});

test("nobody can be named in the history who does not belong to the business", async () => {
  const add = (scope: Scope, userId: string | null) =>
    attempt(scope, sql`insert into audit_log (business_id, user_id, action, changes)
      values (${own.businessId}, ${userId}, 'edit', '{}') returning 1`);
  const addEntry = (scope: Scope, createdBy: string | null) =>
    withScope(db, scope, async (tx) => {
      await tx.insert(schema.transactions).values({ ...typedExpense(own), createdBy });
      return [];
    }).catch(codeOf);
  for (const [who, scope] of scopes().slice(0, 2)) {
    expect(await add(scope, other.userId), who).toBe(NOT_ALLOWED);
    expect(await addEntry(scope, other.userId), who).toBe(NOT_ALLOWED);
    for (const allowed of [own.userId, null]) {
      expect(await add(scope, allowed), who).toHaveLength(1);
      expect(await addEntry(scope, allowed), who).toEqual([]);
    }
  }
});
