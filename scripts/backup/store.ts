import { AwsClient } from "aws4fetch";
import { folderFiles } from "../../src/storage/bill-files";

/** Where copies are kept: away from the site and from its database. */
export interface BackupStore {
  put(path: string, bytes: Uint8Array): Promise<void>;
  get(path: string): Promise<Uint8Array | null>;
  /** The paths of everything in this folder. */
  list(folder: string): Promise<string[]>;
  /** Does not mind paths that are gone already. */
  remove(paths: string[]): Promise<void>;
}

export function folderStore(folder: string): BackupStore {
  const { put, get, list, remove } = folderFiles(folder);
  return { put: (path, bytes) => put(path, bytes, ""), get, list, remove };
}

export interface S3Login {
  /** Such as https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  keyId: string;
  keySecret: string;
}

/** Cloudflare R2, or anything else that speaks S3. */
export function s3Store({ endpoint, bucket, keyId, keySecret }: S3Login): BackupStore {
  const client = new AwsClient({ accessKeyId: keyId, secretAccessKey: keySecret, service: "s3", region: "auto", retries: 3 });
  const root = `${endpoint.replace(/\/+$/, "")}/${bucket}`;
  const ask = async (what: string, address: string, init: { method?: string; body?: BodyInit } = {}) => {
    const answer = await client.fetch(address, { ...init, signal: AbortSignal.timeout(120_000) });
    if (!answer.ok && answer.status !== 404) throw new Error(`The backup storage could not ${what}: status ${answer.status}`);
    return answer;
  };
  /** Only a file may be missing. A bucket that is not there is a mistake. */
  const mustBeThere = (what: string, answer: Response) => {
    if (answer.status === 404) throw new Error(`The backup storage could not ${what}: status 404`);
    return answer;
  };
  return {
    async put(path, bytes) {
      mustBeThere("keep a file", await ask("keep a file", `${root}/${path}`, { method: "PUT", body: Buffer.from(bytes) }));
    },
    async get(path) {
      const answer = await ask("read a file", `${root}/${path}`);
      return answer.status === 404 ? null : new Uint8Array(await answer.arrayBuffer());
    },
    async list(folder) {
      const found: string[] = [];
      for (let next: string | undefined = ""; next !== undefined; ) {
        const query: URLSearchParams = new URLSearchParams({ "list-type": "2", prefix: `${folder}/`, ...(next && { "continuation-token": next }) });
        const page: string = await mustBeThere("list files", await ask("list files", `${root}?${query}`)).text();
        // Our own names hold nothing that XML would write in another way.
        found.push(...[...page.matchAll(/<Key>([^<]+)<\/Key>/g)].map((match) => match[1]));
        next = /<NextContinuationToken>([^<]+)</.exec(page)?.[1];
      }
      return found;
    },
    async remove(paths) {
      for (const path of paths) await ask("remove a file", `${root}/${path}`, { method: "DELETE" });
    },
  };
}
