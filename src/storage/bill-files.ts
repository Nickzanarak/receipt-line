import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { StorageClient } from "@supabase/storage-js";
import { signed } from "@/auth/signed";
import { type Env, isLocal } from "@/lib/env";

export const BUCKET = "bills";
/** Where bills go while developing. Git ignores this folder. */
const LOCAL_FOLDER = "private/dev-files";
const TIMEOUT_MS = 30_000;
/** The most that the storage names at once. */
const LIST_STEP = 1000;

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
  /** The paths of all files in this folder and the folders in it. */
  list(folder: string): Promise<string[]>;
  /** An address at which anybody can look at this file, for so many seconds. */
  link(path: string, seconds: number): Promise<string>;
  /** An address to which a browser can send this one file, with PUT. It works for two hours. */
  uploadLink(path: string): Promise<string>;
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
    async list(folder) {
      const found: string[] = [];
      const inside: string[] = [];
      for (let offset = 0; ; offset += LIST_STEP) {
        const { data, error } = await bucket.list(folder, { limit: LIST_STEP, offset });
        if (error) throw new StorageFailed("list files", (error as Failure).status);
        // A folder has no ID.
        for (const { name, id } of data) (id === null ? inside : found).push(`${folder}/${name}`);
        if (data.length < LIST_STEP) break;
      }
      for (const path of inside) found.push(...(await this.list(path)));
      return found;
    },
    async link(path, seconds) {
      const { data, error } = await bucket.createSignedUrl(path, seconds);
      if (error) throw new StorageFailed("show a file", (error as Failure).status);
      return data.signedUrl;
    },
    async uploadLink(path) {
      const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: true });
      if (error) throw new StorageFailed("take a file", (error as Failure).status);
      return data.signedUrl;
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
    async list(folder) {
      const found = await readdir(place(folder), { recursive: true, withFileTypes: true }).catch((error: { code?: string }) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      return found.filter((entry) => entry.isFile()).map(({ parentPath, name }) => relative(root, join(parentPath, name)).replaceAll(sep, "/"));
    },
    link: (path, seconds) => localLink({ path, may: "read" }, seconds),
    uploadLink: (path) => localLink({ path, may: "write" }, 2 * 60 * 60),
  };
}

/** What an address of our own stands for while developing. The storage does this online. */
export interface LocalFile {
  path: string;
  may: "read" | "write";
}

const localLink = async (file: LocalFile, seconds: number) =>
  `/api/local-files/${await signed("local-file", file, seconds)}`;
