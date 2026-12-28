import { gunzipSync, gzipSync } from "node:zlib";
import { is, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import * as schema from "../../src/db/schema";
import { type Db, rowsOf, type Tx } from "../../src/db/scope";

/** Everything in the database at one moment. */
export interface Snapshot {
  takenAt: string;
  /** Which tables and columns there were. */
  migrations: string[];
  /** Rows as Postgres writes them. We never read numbers in between, so none can change. */
  tables: Record<string, string[]>;
}

/** Every table, each after those that it refers to. */
const TABLES = inOrder();
const ROWS_AT_ONCE = 500;

function inOrder(): string[] {
  const left = new Map(
    Object.values(schema as Record<string, unknown>)
      .filter((value) => is(value, PgTable))
      .map((table) => {
        const { name, foreignKeys } = getTableConfig(table);
        return [name, foreignKeys.map((key) => getTableConfig(key.reference().foreignTable).name)] as const;
      }),
  );
  const order: string[] = [];
  while (left.size > 0) {
    const ready = [...left].filter(([, needs]) => needs.every((name) => !left.has(name))).map(([name]) => name);
    if (ready.length === 0) throw new Error(`These tables refer to each other in a circle: ${[...left.keys()].join(", ")}`);
    for (const name of ready) {
      order.push(name);
      left.delete(name);
    }
  }
  return order;
}

const migrationsOf = async (tx: Tx) =>
  rowsOf<{ hash: string }>(await tx.execute(sql`select hash from drizzle.__drizzle_migrations order by id`)).map(({ hash }) => hash);

/** Without this, a login that may not see every row would silently copy only some. */
export const seeEverything = (tx: Tx) => tx.execute(sql`set local row_security = off`);

export async function takeSnapshot(db: Db): Promise<Snapshot> {
  return db.transaction(
    async (tx) => {
      await seeEverything(tx);
      const migrations = await migrationsOf(tx);
      const tables: Snapshot["tables"] = {};
      for (const name of TABLES) {
        const rows = rowsOf<{ row: string }>(await tx.execute(sql`select to_jsonb(t)::text as row from ${sql.identifier(name)} t`));
        tables[name] = rows.map(({ row }) => row);
      }
      return { takenAt: new Date().toISOString(), migrations, tables };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** Fills an empty database that has the same tables. All of it or nothing. Returns how many rows. */
export async function putBack(db: Db, { migrations, tables }: Snapshot): Promise<number> {
  return db.transaction(async (tx) => {
    await seeEverything(tx);
    const here = await migrationsOf(tx);
    if (here.join() !== migrations.join()) {
      throw new Error(`This database has ${here.length} migrations and the copy ${migrations.length}, or other ones. Use the code of the day of the copy`);
    }
    for (const name of TABLES) {
      // The only row that a new database has.
      if (name === "service_settings") {
        await tx.execute(sql`delete from ${sql.identifier(name)}`);
        continue;
      }
      const [{ used }] = rowsOf<{ used: boolean }>(await tx.execute(sql`select exists (select from ${sql.identifier(name)}) as used`));
      if (used) throw new Error(`This database is not empty: there is something in "${name}"`);
    }
    let count = 0;
    for (const name of TABLES) {
      const rows = tables[name] ?? [];
      for (let i = 0; i < rows.length; i += ROWS_AT_ONCE) {
        const some = `[${rows.slice(i, i + ROWS_AT_ONCE).join(",")}]`;
        const table = sql.identifier(name);
        await tx.execute(sql`insert into ${table} select * from jsonb_populate_recordset(null::${table}, ${some}::jsonb)`);
      }
      const [{ found }] = rowsOf<{ found: number }>(await tx.execute(sql`select count(*)::int as found from ${sql.identifier(name)}`));
      if (found !== rows.length) throw new Error(`"${name}" has ${found} rows instead of ${rows.length}`);
      count += found;
    }
    return count;
  });
}

export const packed = (snapshot: Snapshot): Uint8Array => gzipSync(JSON.stringify(snapshot));
/** Throws when a byte is missing or different: gzip carries a checksum. */
export const unpacked = (bytes: Uint8Array): Snapshot => JSON.parse(gunzipSync(bytes).toString("utf8"));
