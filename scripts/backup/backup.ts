import { createHash } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { files as filesTable, serviceSettings } from "../../src/db/schema";
import type { Db } from "../../src/db/scope";
import { BACKUP_DAYS } from "../../src/entries/allowance";
import type { BillFiles } from "../../src/storage/bill-files";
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
}
export const picturesIn = ({ tables }: Snapshot): Picture[] => (tables.files ?? []).map((row) => JSON.parse(row));
/** By content, so that a picture is copied once and a changed one is not written over the good one. */
export const placeOf = ({ business_id, sha256 }: Picture) => `bills/${business_id}/${sha256}`;
export const isWhole = ({ sha256 }: Picture, bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex") === sha256;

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

/**
 * Copies the database and the pictures that are new, then forgets what no kept
 * copy needs. Nothing is removed before the new copy is complete.
 */
export async function backUp({ db, files, store, now = new Date() }: { db: Db; files: BillFiles; store: BackupStore; now?: Date }): Promise<BackupResult> {
  const snapshot = await takeSnapshot(db);
  const dumps = await dumpsIn(store);
  // Rather no new copy than one of nothing, which in a week would be the only one.
  if (snapshot.tables.users.length === 0 && dumps.length > 0) throw new Error("The database is empty. The older copies stay as they are");

  const problems: string[] = [];
  const pictures = picturesIn(snapshot);
  const have = new Set(await store.list("bills"));
  const missing = [...new Map(pictures.filter((picture) => !have.has(placeOf(picture))).map((picture) => [placeOf(picture), picture])).values()];
  let copied = 0;
  await eachOf(missing, async (picture) => {
    const bytes = await files.get(picture.storage_path);
    if (bytes && isWhole(picture, bytes)) {
      await store.put(placeOf(picture), bytes);
      copied++;
    } else {
      // The customer may have deleted it since we looked.
      const [{ left }] = await db.select({ left: count() }).from(filesTable).where(eq(filesTable.id, picture.id));
      if (left > 0) problems.push(bytes ? "a picture is damaged" : "a picture is missing");
    }
  });
  const dump = dumpAt(now);
  await store.put(dump, packed(snapshot));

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
  const unneeded = allRead ? [...have].filter((path) => !needed.has(path)) : [];
  await store.remove([...tooOld, ...unneeded]);

  await db.update(serviceSettings).set({ backedUpAt: now, backupProblems: problems.length });
  const rows = Object.values(snapshot.tables).reduce((sum, { length }) => sum + length, 0);
  return { rows, pictures: pictures.length, copied, removed: unneeded.length, problems };
}
