import { expect, test } from "vitest";
import { storageClient } from "../../src/storage/bill-files";
import { openBucket } from "./bucket";
import { missingLines } from "./settings";

function storage(exists: boolean) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const client = storageClient({ url: "https://p.supabase.co", key: "k" }, async (input, init) => {
    const method = init?.method ?? "GET";
    calls.push({ method, path: new URL(String(input)).pathname, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (method === "GET" && !exists) return Response.json({ message: "Bucket not found" }, { status: 404 });
    return Response.json({ name: "bills" });
  });
  return { client, calls };
}

test.each([
  [false, "POST", "/storage/v1/bucket"],
  [true, "PUT", "/storage/v1/bucket/bills"],
])("the bucket is private and limited, whether it exists (%s) or not", async (exists, method, path) => {
  const { client, calls } = storage(exists);
  await openBucket(client);
  expect(calls[1]).toMatchObject({ method, path, body: { public: false, file_size_limit: 10 * 1024 * 1024 } });
});

test("new settings are added to the file of the owner, and none twice", () => {
  const file = "DATABASE_ADMIN_URL=x\nLINE_LOGIN_CHANNEL_ID=1\nLINE_LOGIN_CHANNEL_SECRET=\nNEXT_PUBLIC_LIFF_ID=2\n";
  const added = missingLines(file);
  expect(added).toContain("\nSUPABASE_SECRET_KEY=\n");
  expect(added).toContain("\nLINE_BOT_CHANNEL_ID=\nLINE_BOT_CHANNEL_SECRET=\n");
  expect(added).not.toContain("DATABASE_ADMIN_URL");
  expect(added).not.toContain("LINE_LOGIN");
  expect(missingLines(file + added)).toBe("");
});
