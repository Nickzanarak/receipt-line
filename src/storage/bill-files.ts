import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { StorageClient } from "@supabase/storage-js";
import { type Env, isLocal } from "@/lib/env";

export const BUCKET = "bills";
/** Where bills go while developing. Git ignores this folder. */
const LOCAL_FOLDER = "private/dev-files";
const TIMEOUT_MS = 30_000;

/**
 * Where the pictures of bills are. The storage knows no customers: only pass a
 * path that came out of the table `files` in the scope of whoever is asking.
 */
export interface BillFiles {
  /** Replaces what was stored under this path before. */
  put(path: string, bytes: Uint8Array, mediaType: string): Promise<void>;
  get(path: string): Promise<Uint8Array | null>;
  /** Does not mind paths that are gone already. */
  remove(paths: string[]): Promise<void>;
}

/** The storage failed. Says how, but not which bill. */
export class StorageFailed extends Error {
  override name = "StorageFailed";
  readonly code: string;
  constructor(what: string, status: number | string | undefined) {
    super(`The storage could not ${what}`);
    this.code = `status ${status ?? "unknown"}`;
  }
}

export function billFiles(env: Env = process.env): BillFiles {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = env;
  if (url && key) return supabaseFiles({ url, key });
  if (isLocal(env) && !url && !key) return folderFiles(LOCAL_FOLDER);
  throw new Error("SUPABASE_URL or SUPABASE_SECRET_KEY is not set");
}

export function storageClient({ url, key }: { url: string; key: string }, fetcher: typeof fetch = fetch) {
  const withTimeout: typeof fetch = (input, init) =>
    fetcher(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const headers = { apikey: key, authorization: `Bearer ${key}` };
  return new StorageClient(new URL("/storage/v1", url).href, headers, withTimeout);
}

export function supabaseFiles(login: { url: string; key: string }, fetcher?: typeof fetch): BillFiles {
  const bucket = storageClient(login, fetcher).from(BUCKET);
  type Failure = { status?: number; statusCode?: string };
  return {
    async put(path, bytes, mediaType) {
      const { error } = await bucket.upload(path, bytes, { contentType: mediaType, upsert: true });
      if (error) throw new StorageFailed("keep a file", (error as Failure).status);
    },
    async get(path) {
      const { data, error } = await bucket.download(path);
      if (!error) return new Uint8Array(await data.arrayBuffer());
      const { status, statusCode } = error as Failure;
      // Some versions answer 400 and name the real status inside.
      if (status === 404 || statusCode === "404") return null;
      throw new StorageFailed("read a file", status);
    },
    async remove(paths) {
      if (paths.length === 0) return;
      const { error } = await bucket.remove(paths);
      if (error) throw new StorageFailed("remove a file", (error as Failure).status);
    },
  };
}

export function folderFiles(folder: string): BillFiles {
  const root = resolve(folder);
  const place = (path: string) => {
    const full = resolve(root, path);
    if (!full.startsWith(root + sep)) throw new Error("This path leaves the folder");
    return full;
  };
  return {
    async put(path, bytes) {
      const full = place(path);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, bytes);
    },
    async get(path) {
      const full = place(path);
      try {
        return new Uint8Array(await readFile(full));
      } catch (error) {
        if ((error as { code?: string }).code === "ENOENT") return null;
        throw error;
      }
    },
    async remove(paths) {
      await Promise.all(paths.map((path) => rm(place(path), { force: true })));
    },
  };
}
