import { createHash } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { files as filesTable, serviceSettings } from "../../src/db/schema";
import type { Db } from "../../src/db/scope";
import { BACKUP_DAYS } from "../../src/entries/allowance";
import type { BillFiles } from "../../src/storage/bill-files";
import { patiently } from "../online/settings";
import { packed, type Snapshot, takeSnapshot, unpacked } from "./snapshot";
import type { BackupStore } from "./store";

const DAY_MS = 24 * 60 * 60 * 1000;
const AT_ONCE = 5;

/** The columns of `files` that matter here, as the snapshot has them. */
export interface Picture {
  id: string;
  business_id: string;
  storage_path: string;
  sha256: string;
  media_type: string;
  /** An upload that nobody finished has none, and may have no picture either. */
  hasEntry: boolean;
}
export function picturesIn({ tables }: Snapshot): Picture[] {
  const used = new Set((tables.transactions ?? []).map((row) => (JSON.parse(row) as { file_id: string | null }).file_id));
  return (tables.files ?? []).map((row) => {
    const file = JSON.parse(row) as Omit<Picture, "hasEntry">;
    return { ...file, hasEntry: used.has(file.id) };
  });
}
/** A problem of the copy, found by whoever looks into it. */
export const MISSING = "a picture is missing in the copy";
/** By content, so that a picture is copied once and a changed one is not written over the good one. */
export const placeOf = ({ business_id, sha256 }: Pick<Picture, "business_id" | "sha256">) => `bills/${business_id}/${sha256}`;
export const isWhole = ({ sha256 }: Pick<Picture, "sha256">, bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex") === sha256;

const dumpAt = (moment: Date) => `database/${moment.toISOString().replaceAll(":", "-")}.json.gz`;
/** Our names sort by time. */
const momentOf = (dump: string) => Date.parse(dump.slice("database/".length).replace(/T(\d\d)-(\d\d)-([\d.]+Z).*/, "T$1:$2:$3"));
export const dumpsIn = async (store: BackupStore) => (await store.list("database")).sort();

export async function eachOf<T>(items: T[], run: (item: T) => Promise<void>): Promise<void> {
  const left = [...items];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let item = left.shift(); item; item = left.shift()) await run(item); }));
}

export interface BackupResult {
  rows: number;
  pictures: number;
  copied: number;
  removed: number;
  /** What kind of thing went wrong, without anything from a customer. */
  problems: string[];
}

interface Backup {
  db: Db;
  files: BillFiles;
  store: BackupStore;
  /** Tries to bring back the newest copy, somewhere to throw away. */
  check: () => Promise<{ problems: string[] }>;
  now?: Date;
  waitMs?: number;
}

/**
 * Copies the database and the pictures that are new, then forgets what no kept
 * copy needs. Nothing is removed before the new copy has shown that it can be
 * brought back. A picture that makes trouble does not keep the others, or the
 * entries, from being copied.
 */
export async function backUp({ db, files, store, check, now = new Date(), waitMs }: Backup): Promise<BackupResult> {
  const snapshot = await takeSnapshot(db);
  const dumps = await dumpsIn(store);
  // Rather no new copy than one of nothing, which in a week would be the only one.
  if (snapshot.tables.users.length === 0 && dumps.length > 0) throw new Error("The database is empty. The older copies stay as they are");

  // First, so that nothing about the pictures can cost us the entries.
  const dump = dumpAt(now);
  await store.put(dump, packed(snapshot));

  const problems: string[] = [];
  const pictures = picturesIn(snapshot);
  const have = new Set(await store.list("bills"));
  const missing = [...new Map(pictures.filter((picture) => !have.has(placeOf(picture))).map((picture) => [placeOf(picture), picture])).values()];
  let copied = 0;
  await eachOf(missing, async (picture) => {
    try {
      const bytes = await patiently(() => files.get(picture.storage_path), { times: 3, waitMs });
      if (bytes && isWhole(picture, bytes)) {
        await patiently(() => store.put(placeOf(picture), bytes), { times: 3, waitMs });
        copied++;
      } else if (picture.hasEntry) {
        // The customer may have deleted it since we looked.
        const [{ left }] = await db.select({ left: count() }).from(filesTable).where(eq(filesTable.id, picture.id));
        if (left > 0) problems.push(bytes ? "a picture is damaged" : "a picture is missing");
      }
    } catch {
      problems.push("a picture could not be copied");
    }
  });
  const isUsable = await check().then(
    (found) => {
      // Those that are missing are among our problems, unless the customer deleted them.
      problems.push(...found.problems.filter((problem) => problem !== MISSING));
      return true;
    },
    (error: Error) => {
      problems.push(`the copy could not be brought back (${error.name === "Error" && !error.cause ? error.message : error.name})`);
      return false;
    },
  );

  const tooOld = dumps.filter((name) => now.getTime() - momentOf(name) > BACKUP_DAYS * DAY_MS);
  const needed = new Set(pictures.map(placeOf));
  let allRead = true;
  for (const name of dumps.filter((name) => !tooOld.includes(name) && name !== dump)) {
    try {
      const bytes = await store.get(name);
      for (const picture of picturesIn(unpacked(bytes!))) needed.add(placeOf(picture));
    } catch {
      allRead = false;
      problems.push("an older copy of the database cannot be read");
    }
  }
  const unneeded = isUsable && allRead ? [...have].filter((path) => !needed.has(path)) : [];
  if (isUsable) await store.remove([...tooOld, ...unneeded]);

  await db.update(serviceSettings).set({ backedUpAt: now, backupProblems: problems.length });
  const rows = Object.values(snapshot.tables).reduce((sum, { length }) => sum + length, 0);
  return { rows, pictures: pictures.length, copied, removed: unneeded.length, problems };
}
