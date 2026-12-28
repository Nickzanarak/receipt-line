import { connect } from "../../src/db/client";
import type { Env } from "../../src/lib/env";
import { supabaseFiles } from "../../src/storage/bill-files";
import { createTestDb } from "../../tests/helpers/db";
import { projectUrl, readable } from "../online/settings";
import { backUp, dumpsIn } from "./backup";
import { checkCopy, restore, restorePictures } from "./restore";
import { type BackupStore, folderStore, s3Store } from "./store";
import { wanted } from "./words";

/**
 * tsx --env-file=… scripts/backup/run.ts …
 *
 * copy              copies the database and the new pictures, and checks the copy
 * check             puts the newest copy into a database in memory and throws that away
 * restore [name]    fills an empty database and storage, those of the env file
 * restore-pictures  brings back what "restore" could not, when the line was bad
 *
 * With BACKUP_FOLDER, copies are in a folder of this computer. Prints numbers only: the logs of our repository are public.
 */
function need(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function openStore(env: Env): BackupStore {
  if (env.BACKUP_FOLDER) return folderStore(env.BACKUP_FOLDER);
  return s3Store({
    endpoint: need(env, "BACKUP_ENDPOINT"),
    bucket: need(env, "BACKUP_BUCKET"),
    keyId: need(env, "BACKUP_KEY_ID"),
    keySecret: need(env, "BACKUP_KEY_SECRET"),
  });
}

async function run(words: string[], env: Env) {
  const { what, from } = wanted(words);
  const store = openStore(env);
  const check = async () => checkCopy({ db: await createTestDb(), store });
  if (what === "check") return check();
  const address = need(env, "DATABASE_ADMIN_URL");
  const files = supabaseFiles({ url: projectUrl(address), key: need(env, "SUPABASE_SECRET_KEY") });
  const db = connect(readable(address));
  try {
    if (what === "copy") return await backUp({ db, files, store, check });
    if (what === "restore-pictures") return await restorePictures({ db, files, store });
    const dump = from ?? (await dumpsIn(store)).at(-1);
    // Before anything is written, so that the wrong one can still be stopped.
    if (dump) console.log(`bringing back ${dump}`);
    return await restore({ db, files, store, from: dump });
  } finally {
    await db.$client.end();
  }
}

run(process.argv.slice(2), process.env)
  .then(({ problems, ...counts }) => {
    console.log(Object.entries(counts).map(([name, value]) => `${name}: ${value}`).join("\n"));
    for (const problem of new Set(problems)) console.log(`${problems.filter((other) => other === problem).length} × ${problem}`);
    process.exit(problems.length > 0 ? 1 : 0);
  })
  .catch((error: Error & { code?: string; cause?: { code?: string } }) => {
    // An error of the database repeats the statement, with what is in it.
    const isOurs = error.name === "Error" && !error.cause;
    console.error(`failed: ${isOurs ? error.message : `${error.name} ${error.code ?? error.cause?.code ?? ""}`}`);
    process.exit(1);
  });
