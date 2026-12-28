import type { Db } from "../../src/db/scope";
import type { BillFiles } from "../../src/storage/bill-files";
import { dumpsIn, eachOf, isWhole, picturesIn, placeOf } from "./backup";
import { putBack, unpacked } from "./snapshot";
import type { BackupStore } from "./store";

/** Puts the entries of a copy into an empty database, the newest copy unless `from` names another. */
async function open(db: Db, store: BackupStore, from?: string) {
  const dump = from ?? (await dumpsIn(store)).at(-1);
  const bytes = dump ? await store.get(dump) : null;
  if (!dump || !bytes) throw new Error("There is no copy to bring back");
  const snapshot = unpacked(bytes);
  return { dump, rows: await putBack(db, snapshot), pictures: picturesIn(snapshot) };
}

/** Fills an empty database and an empty storage. */
export async function restore({ db, files, store, from }: { db: Db; files: BillFiles; store: BackupStore; from?: string }) {
  // The database first, because it refuses to be written over.
  const { dump, rows, pictures } = await open(db, store, from);
  const problems: string[] = [];
  await eachOf(pictures, async (picture) => {
    const bytes = await store.get(placeOf(picture));
    if (bytes && isWhole(picture, bytes)) await files.put(picture.storage_path, bytes, picture.media_type);
    else problems.push(bytes ? "a picture is damaged in the copy" : "a picture is missing in the copy");
  });
  return { dump, rows, pictures: pictures.length - problems.length, problems };
}

/** Whether the newest copy could be brought back. `db` is one to throw away. */
export async function checkCopy({ db, store }: { db: Db; store: BackupStore }) {
  const { dump, rows, pictures } = await open(db, store);
  const have = new Set(await store.list("bills"));
  const problems = pictures.filter((picture) => !have.has(placeOf(picture))).map(() => "a picture is missing in the copy");
  return { dump, rows, pictures: pictures.length, problems };
}
