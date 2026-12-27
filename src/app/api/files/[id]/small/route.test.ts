import { readFileSync } from "node:fs";
import sharp from "sharp";
import { beforeEach, expect, test, vi } from "vitest";
import { type Session, sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { addBusiness, addTransaction, createTestDb, type TestBusiness } from "../../../../../../tests/helpers/db";

const db = await createTestDb();
const stored = new Map<string, Uint8Array>();
let cookie: string | undefined;
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/storage/bill-files", () => ({
  billFiles: () => ({ get: async (path: string) => stored.get(path) ?? null }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
const { GET } = await import("@/app/api/files/[id]/small/route");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const come = async (session: Session) => {
  cookie = (await sessionCookie(session)).value;
};
const get = (id: string) => GET(new Request("http://localhost"), { params: Promise.resolve({ id }) });

let files = 0;
async function entryWith(business: TestBusiness, bytes: Uint8Array, mediaType: string) {
  const storagePath = `${business.businessId}/${++files}`;
  stored.set(storagePath, bytes);
  const [file] = await db
    .insert(schema.files)
    .values({ businessId: business.businessId, storagePath, sha256: "a".repeat(64), mediaType, sizeBytes: 1 })
    .returning();
  return (await addTransaction(db, business, { fileId: file.id })).id;
}
const photo = new Uint8Array(
  await sharp({ create: { width: 1200, height: 1600, channels: 3, background: "white" } }).jpeg().toBuffer(),
);
beforeEach(() => come({ userId: shop.userId }));

test("a bill in the list has a small picture that only this browser keeps", async () => {
  const response = await get(await entryWith(shop, photo, "image/jpeg"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toMatch(/^private, max-age=/);
  const { format, width, height } = await sharp(await response.arrayBuffer()).metadata();
  expect({ format, width, height }).toEqual({ format: "jpeg", width: 104, height: 120 });
});

test("so has a photo of an iPhone", async () => {
  const heic = new Uint8Array(readFileSync("tests/fixtures/two-colours.heic"));
  const response = await get(await entryWith(shop, heic, "image/heic"));
  expect((await sharp(await response.arrayBuffer()).metadata()).format).toBe("jpeg");
});

test("nobody sees a bill of others", async () => {
  const theirs = await entryWith(other, photo, "image/jpeg");
  expect((await get(theirs)).status).toBe(404);
  cookie = undefined;
  expect((await get(theirs)).status).toBe(401);
});

test("what has no picture is not found", async () => {
  const typed = await addTransaction(db, shop);
  const broken = await entryWith(shop, photo.slice(0, 40), "image/jpeg");
  const pdf = await entryWith(shop, new TextEncoder().encode("%PDF-1.4"), "application/pdf");
  for (const id of [typed.id, broken, pdf, crypto.randomUUID(), "x"]) {
    expect((await get(id)).status).toBe(404);
  }
});
