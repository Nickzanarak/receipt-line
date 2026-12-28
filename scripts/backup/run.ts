import { connect } from "../../src/db/client";
import type { Env } from "../../src/lib/env";
import { supabaseFiles } from "../../src/storage/bill-files";
import { createTestDb } from "../../tests/helpers/db";
import { projectUrl, readable } from "../online/settings";
import { backUp } from "./backup";
import { checkCopy, restore } from "./restore";
import { type BackupStore, folderStore, s3Store } from "./store";

/**
 * tsx --env-file=… scripts/backup/run.ts copy|check|restore [--folder private/…] [--from database/…]
 *
 * copy     copies the database and the new pictures
 * check    puts the newest copy into a database in memory and throws that away
 * restore  fills an empty database and storage, those of the env file
 *
 * Prints numbers only: the logs of our repository are public.
 */
const after = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);

function need(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function openStore(env: Env): BackupStore {
  const folder = after("--folder");
  if (folder) return folderStore(folder);
  return s3Store({
    endpoint: need(env, "BACKUP_ENDPOINT"),
    bucket: need(env, "BACKUP_BUCKET"),
    keyId: need(env, "BACKUP_KEY_ID"),
    keySecret: need(env, "BACKUP_KEY_SECRET"),
  });
}

async function run(what: string | undefined, env: Env) {
  const store = openStore(env);
  if (what === "check") return checkCopy({ db: await createTestDb(), store });
  if (what !== "copy" && what !== "restore") throw new Error("Say what to do: copy, check or restore");
  const address = need(env, "DATABASE_ADMIN_URL");
  const files = supabaseFiles({ url: projectUrl(address), key: need(env, "SUPABASE_SECRET_KEY") });
  const db = connect(readable(address));
  try {
    return what === "copy" ? await backUp({ db, files, store }) : await restore({ db, files, store, from: after("--from") });
  } finally {
    await db.$client.end();
  }
}

run(process.argv[2], process.env)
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
