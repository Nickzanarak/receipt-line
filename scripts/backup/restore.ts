import { randomInt } from "node:crypto";
import { files as filesTable, transactions } from "../../src/db/schema";
import type { Db } from "../../src/db/scope";
import type { BillFiles } from "../../src/storage/bill-files";
import { patiently } from "../online/settings";
import { dumpsIn, eachOf, isWhole, MISSING, picturesIn, placeOf } from "./backup";
import { putBack, seeEverything, unpacked } from "./snapshot";
import type { BackupStore } from "./store";

/** Puts the entries of a copy into an empty database, the newest copy unless `from` names another. */
async function open(db: Db, store: BackupStore, from?: string) {
  const dump = from ?? (await dumpsIn(store)).at(-1);
  const bytes = dump ? await store.get(dump) : null;
  if (!dump || !bytes) throw new Error(`There is no copy to bring back${from ? ` with the name ${from}` : ""}`);
  const snapshot = unpacked(bytes);
  return { dump, rows: await putBack(db, snapshot), pictures: picturesIn(snapshot) };
}

interface Pictures {
  db: Db;
  files: BillFiles;
  store: BackupStore;
  waitMs?: number;
}

/**
 * Fills an empty database and an empty storage. The database first, because it
 * refuses to be written over. What did not work with the pictures can be made up
 * for with `restorePictures`.
 */
export async function restore({ from, ...into }: Pictures & { from?: string }) {
  const { dump, rows } = await open(into.db, into.store, from);
  return { dump, rows, ...(await restorePictures(into)) };
}

/** Brings back the pictures that the database knows and the storage does not have. As often as you like. */
export async function restorePictures({ db, files, store, waitMs }: Pictures) {
  const { known, used } = await db.transaction(async (tx) => {
    await seeEverything(tx);
    const entries = await tx.selectDistinct({ fileId: transactions.fileId }).from(transactions);
    return { known: await tx.select().from(filesTable), used: new Set(entries.map(({ fileId }) => fileId)) };
  });
  const there = new Set<string>();
  for (const businessId of new Set(known.map((file) => file.businessId))) {
    for (const path of await patiently(() => files.list(businessId), { times: 3, waitMs })) there.add(path);
  }
  const missing = known.filter(({ storagePath }) => !there.has(storagePath));
  const problems: string[] = [];
  let broughtBack = 0;
  await eachOf(missing, async ({ id, businessId, sha256, storagePath, mediaType }) => {
    try {
      const bytes = await patiently(() => store.get(placeOf({ business_id: businessId, sha256 })), { times: 3, waitMs });
      if (bytes && isWhole({ sha256 }, bytes)) {
        await patiently(() => files.put(storagePath, bytes, mediaType), { times: 3, waitMs });
        broughtBack++;
      } else if (bytes) problems.push("a picture is damaged in the copy");
      // Without an entry it is an upload that nobody finished.
      else if (used.has(id)) problems.push(MISSING);
    } catch {
      problems.push("a picture could not be put back, run restore-pictures");
    }
  });
  return { pictures: known.length, broughtBack, problems };
}

const SAMPLE = 20;

/** Whether the newest copy could be brought back. `db` is one to throw away. Looks into some of the pictures. */
export async function checkCopy({ db, store }: { db: Db; store: BackupStore }) {
  const { dump, rows, pictures } = await open(db, store);
  const have = new Set(await store.list("bills"));
  const problems = pictures.filter((picture) => picture.hasEntry && !have.has(placeOf(picture))).map(() => MISSING);
  const there = pictures.filter((picture) => have.has(placeOf(picture)));
  const some = Array.from({ length: Math.min(SAMPLE, there.length) }, () => there.splice(randomInt(there.length), 1)[0]);
  await eachOf(some, async (picture) => {
    const bytes = await store.get(placeOf(picture));
    if (!bytes || !isWhole(picture, bytes)) problems.push("a picture is damaged in the copy");
  });
  return { dump, rows, pictures: pictures.length, problems };
}
