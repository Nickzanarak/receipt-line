import { readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { type Session, sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { addBusiness, addTransaction, createTestDb, type TestBusiness } from "../../../../../tests/helpers/db";

const db = await createTestDb();
const stored = new Map<string, Uint8Array>();
let cookie: string | undefined;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/storage/bill-files", () => ({
  billFiles: () => ({
    get: async (path: string) => stored.get(path) ?? null,
    link: async (path: string, seconds: number) => `https://storage.example/${path}?for=${seconds}`,
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
const { GET } = await import("@/app/api/files/[id]/route");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const come = async (session: Session) => {
  cookie = (await sessionCookie(session)).value;
};
const get = (id: string) => GET(new Request("http://localhost"), { params: Promise.resolve({ id }) });
beforeEach(() => come({ userId: shop.userId }));

let files = 0;
async function entryWith(business: TestBusiness, mediaType: string, bytes = new Uint8Array([1])) {
  const storagePath = `${business.businessId}/${++files}`;
  stored.set(storagePath, bytes);
  const [file] = await db
    .insert(schema.files)
    .values({ businessId: business.businessId, storagePath, sha256: "a".repeat(64), mediaType, sizeBytes: 1 })
    .returning();
  return { id: (await addTransaction(db, business, { fileId: file.id })).id, storagePath };
}

test.each(["image/jpeg", "application/pdf"])("a bill (%s) opens at an address that works for five minutes", async (type) => {
  const { id, storagePath } = await entryWith(shop, type);
  const response = await get(id);
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(`https://storage.example/${storagePath}?for=300`);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

test("a photo of an iPhone comes as a JPEG, which every browser can show", async () => {
  const { id } = await entryWith(shop, "image/heic", new Uint8Array(readFileSync("tests/fixtures/two-colours.heic")));
  const response = await get(id);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(new Uint8Array(await response.arrayBuffer()).subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

test("a photo that nobody can open is not found", async () => {
  expect((await get((await entryWith(shop, "image/heic")).id)).status).toBe(404);
});

test("others see nothing", async () => {
  const { id } = await entryWith(other, "image/jpeg");
  const typed = await addTransaction(db, shop);
  for (const wrong of [id, typed.id, crypto.randomUUID(), "x"]) expect((await get(wrong)).status).toBe(404);
  cookie = undefined;
  expect((await get(id)).status).toBe(401);
});
