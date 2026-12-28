import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { folderStore, s3Store } from "./store";

/** Behaves like S3 for the four things we ask of it, two names per page. */
const kept = new Map<string, Buffer>();
const seen: { method: string; login: string }[] = [];
let broken = false;
const server = createServer(async (request, answer) => {
  const url = new URL(request.url!, "http://s3");
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  seen.push({ method: request.method!, login: request.headers.authorization ?? "" });
  if (broken) return void answer.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
  const key = url.pathname.replace("/copies/", "");
  if (request.method === "GET" && url.searchParams.get("list-type") === "2") {
    const names = [...kept.keys()].filter((name) => name.startsWith(url.searchParams.get("prefix")!)).sort();
    const from = Number(url.searchParams.get("continuation-token") ?? 0);
    const more = names.length > from + 2 ? `<IsTruncated>true</IsTruncated><NextContinuationToken>${from + 2}</NextContinuationToken>` : "<IsTruncated>false</IsTruncated>";
    return void answer.end(`<ListBucketResult>${more}${names.slice(from, from + 2).map((name) => `<Contents><Key>${name}</Key></Contents>`).join("")}</ListBucketResult>`);
  }
  if (request.method === "PUT") kept.set(key, Buffer.concat(chunks));
  if (request.method === "DELETE") kept.delete(key);
  if (request.method !== "GET") return void answer.writeHead(request.method === "PUT" ? 200 : 204).end();
  const found = kept.get(key);
  answer.writeHead(found ? 200 : 404).end(found);
});
const FOLDER = "private/try-backup-store";
let endpoint: string;
beforeAll(async () => {
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await rm(FOLDER, { recursive: true, force: true });
});
const s3 = () => s3Store({ endpoint, bucket: "copies", keyId: "KEY", keySecret: "SECRET" });

describe.each([["a folder", () => folderStore(FOLDER)], ["S3", s3]])("%s", (_, open) => {
  test("gives back what it was given, names it, and forgets it", async () => {
    const store = open();
    const names = ["bills/a/1", "bills/a/2", "bills/b/3", "database/x.json.gz"];
    for (const name of names) await store.put(name, new TextEncoder().encode(name));
    expect(new TextDecoder().decode((await store.get("bills/a/2"))!)).toBe("bills/a/2");
    expect((await store.list("bills")).sort()).toEqual(names.slice(0, 3));
    await store.remove(["bills/a/1", "bills/never-there"]);
    expect(await store.get("bills/a/1")).toBeNull();
    expect((await store.list("bills")).sort()).toEqual(names.slice(1, 3));
    expect(await store.list("nothing")).toEqual([]);
  });
});

test("S3 is asked with a signature, and a refusal is an error without the key", async () => {
  expect(new Set(seen.map(({ method }) => method))).toEqual(new Set(["PUT", "GET", "DELETE"]));
  for (const { login } of seen) expect(login).toMatch(/^AWS4-HMAC-SHA256 Credential=KEY\/\d{8}\/auto\/s3\/aws4_request, .*Signature=[0-9a-f]{64}$/);
  broken = true;
  const store = s3();
  for (const ask of [() => store.get("bills/a/2"), () => store.list("bills"), () => store.put("x", new Uint8Array()), () => store.remove(["x"])]) {
    const error = await ask().catch((e: Error) => e);
    expect(String(error)).toMatch(/403/);
    expect(String(error)).not.toMatch(/SECRET/);
  }
});
