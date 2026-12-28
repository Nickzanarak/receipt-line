import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { billFiles, folderFiles, supabaseFiles } from "@/storage/bill-files";

const PATH = "0b2c5c1e-7d1a-4c3f-8a51-1f2e3d4c5b6a/1b2c5c1e-7d1a-4c3f-8a51-1f2e3d4c5b6a.jpg";
const bytes = new Uint8Array([1, 2, 255]);

describe("bills in a folder on this computer", async () => {
  const folder = await mkdtemp(join(tmpdir(), "bills-"));
  afterAll(() => rm(folder, { recursive: true }));
  const files = folderFiles(folder);

  test("can be stored, stored again, read and removed", async () => {
    await files.put(PATH, new Uint8Array([9]), "image/jpeg");
    await files.put(PATH, bytes, "image/jpeg");
    expect(await files.get(PATH)).toEqual(bytes);
    await files.remove([PATH]);
    expect(await files.get(PATH)).toBeNull();
    await files.remove([PATH]);
  });

  test("are all found under their business", async () => {
    for (const path of ["shop/1.jpg", "shop/web/2.png", "shop2/3.jpg"]) await files.put(path, bytes, "image/jpeg");
    expect((await files.list("shop")).sort()).toEqual(["shop/1.jpg", "shop/web/2.png"]);
    expect(await files.list("nobody")).toEqual([]);
  });

  test("never leave the folder", async () => {
    await expect(files.put("../outside.jpg", bytes, "image/jpeg")).rejects.toThrow("path");
    await expect(files.get("a/../../outside.jpg")).rejects.toThrow("path");
  });
});

describe("bills at Supabase", () => {
  function storage(...replies: { status: number; body?: BodyInit }[]) {
    const sent: { method: string; url: string; headers: Headers; body: unknown }[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      sent.push({ method: init?.method ?? "GET", url: String(url), headers: new Headers(init?.headers), body: init?.body });
      const { status, body = "{}" } = replies[sent.length - 1];
      return new Response(body, { status, headers: { "content-type": "application/json" } });
    };
    return { sent, files: supabaseFiles({ url: "https://project.supabase.co", key: "sb_secret_x" }, fetcher) };
  }

  test("are stored with our key and may be stored a second time", async () => {
    const { sent, files } = storage({ status: 200, body: '{"Key":"bills/x"}' });
    await files.put(PATH, bytes, "image/jpeg");
    expect(sent[0]).toMatchObject({
      method: "POST",
      url: `https://project.supabase.co/storage/v1/object/bills/${PATH}`,
    });
    expect(sent[0].headers.get("apikey")).toBe("sb_secret_x");
    expect(sent[0].headers.get("x-upsert")).toBe("true");
    expect(sent[0].headers.get("content-type")).toBe("image/jpeg");
  });

  test("are read as they were stored", async () => {
    const { files } = storage({ status: 200, body: bytes });
    expect(await files.get(PATH)).toEqual(bytes);
  });

  test.each([
    { status: 404, body: '{"statusCode":"404","error":"not_found","message":"Object not found"}' },
    { status: 400, body: '{"statusCode":"404","error":"not_found","message":"Object not found"}' },
  ])("that do not exist are null ($status)", async (reply) => {
    expect(await storage(reply).files.get(PATH)).toBeNull();
  });

  test("are removed through the API, which also removes the content", async () => {
    const { sent, files } = storage({ status: 200, body: "[]" });
    await files.remove([PATH]);
    await files.remove([]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "DELETE", url: "https://project.supabase.co/storage/v1/object/bills" });
    expect(JSON.parse(String(sent[0].body))).toEqual({ prefixes: [PATH] });
  });

  test("are all found under their business, also in folders and when there are very many", async () => {
    const file = (name: string) => ({ name, id: "x" });
    const { sent, files } = storage(
      { status: 200, body: JSON.stringify([{ name: "web", id: null }, ...Array.from({ length: 999 }, (_, i) => file(`${i}.jpg`))]) },
      { status: 200, body: JSON.stringify([file("last.jpg")]) },
      { status: 200, body: JSON.stringify([file("up.png")]) },
    );
    const found = await files.list("shop");
    expect(found).toHaveLength(1001);
    expect(found).toEqual(expect.arrayContaining(["shop/0.jpg", "shop/last.jpg", "shop/web/up.png"]));
    expect(sent.map(({ url }) => url)).toEqual(Array(3).fill("https://project.supabase.co/storage/v1/object/list/bills"));
    expect(sent.map(({ body }) => JSON.parse(String(body)))).toMatchObject([
      { prefix: "shop", limit: 1000, offset: 0 },
      { prefix: "shop", limit: 1000, offset: 1000 },
      { prefix: "shop/web", limit: 1000, offset: 0 },
    ]);
  });

  test("are looked at through an address that ends", async () => {
    const { sent, files } = storage({ status: 200, body: `{"signedURL":"/object/sign/bills/${PATH}?token=t"}` });
    expect(await files.link(PATH, 300)).toBe(`https://project.supabase.co/storage/v1/object/sign/bills/${PATH}?token=t`);
    expect(JSON.parse(String(sent[0].body))).toEqual({ expiresIn: 300 });
  });

  test("are sent to an address for this one file, also a second time", async () => {
    const { sent, files } = storage({ status: 200, body: `{"url":"/object/upload/sign/bills/${PATH}?token=t"}` });
    expect(await files.uploadLink(PATH)).toBe(
      `https://project.supabase.co/storage/v1/object/upload/sign/bills/${PATH}?token=t`,
    );
    expect(sent[0].headers.get("x-upsert")).toBe("true");
  });

  test("tell only the status when something fails", async () => {
    for (const run of ["put", "get", "remove", "link", "uploadLink"] as const) {
      const { files } = storage({ status: 500, body: '{"message":"secret detail"}' });
      const result =
        run === "put" ? files.put(PATH, bytes, "image/jpeg")
        : run === "remove" ? files.remove([PATH])
        : run === "link" ? files.link(PATH, 300)
        : files[run](PATH);
      await expect(result).rejects.toMatchObject({ name: "StorageFailed", code: "status 500" });
      await expect(result).rejects.not.toThrow("secret detail");
    }
  });
});

test("which place is used depends on the settings", () => {
  expect(() => billFiles({ NODE_ENV: "production" })).toThrow("SUPABASE_URL");
  expect(() => billFiles({ NODE_ENV: "development", SUPABASE_URL: "https://x.supabase.co" })).toThrow("SUPABASE");
  expect(billFiles({ NODE_ENV: "development" })).toBeDefined();
  expect(billFiles({ NODE_ENV: "production", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SECRET_KEY: "k" })).toBeDefined();
});
