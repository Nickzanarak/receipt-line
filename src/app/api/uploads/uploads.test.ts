import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import { checkBill } from "@/bill/check-bill";
import type { ReadResult } from "@/bill/read-bill";
import * as schema from "@/db/schema";
import { sampleRaw } from "../../../../tests/helpers/bill-reader";
import { makePhoto } from "../../../../tests/helpers/chat";
import { addBusiness, createTestDb } from "../../../../tests/helpers/db";
import { memoryFiles } from "../../../../tests/helpers/files";

const db = await createTestDb();
const files = memoryFiles();
let cookie: string | undefined;
let result: ReadResult;
const readBill = vi.fn(async (): Promise<ReadResult> => result);
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("@/storage/bill-files", () => ({ billFiles: () => files }));
const alertNow = vi.fn(async () => {});
vi.mock("@/chat/run", () => ({ readerFrom: () => readBill, alertNow }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => run() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie === undefined ? undefined : { value: cookie }) }),
}));
const { POST: begin } = await import("@/app/api/uploads/route");
const { POST: finish } = await import("@/app/api/uploads/[id]/route");

const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const comeAs = async ({ userId }: { userId: string }) => {
  cookie = (await sessionCookie({ userId })).value;
};
const usage = { model: "gpt-6-luna", inputTokens: 7000, outputTokens: 260, ms: 2900 };
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [schema.transactions, schema.files, schema.aiUsage]) await db.delete(table);
  files.stored.clear();
  readBill.mockClear();
  const ctx = { today: "2026-12-27", ownNames: [], ownTaxIds: [], categories: { expense: ["อื่นๆ"], income: ["อื่นๆ"] } };
  const raw = sampleRaw();
  raw.fields.docDate = { text: "2026-12-26", clarity: "clear" };
  result = { ok: true, bill: checkBill(raw, ctx), usage };
  await comeAs(shop);
});

const SITE = "https://receipts.example";
const post = (path: string, body: unknown, origin = SITE) =>
  new NextRequest(`${SITE}${path}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });
const facts = (id: string, bytes: Uint8Array) => ({
  id,
  head: Buffer.from(bytes.subarray(0, 64)).toString("base64"),
  size: bytes.byteLength,
  sha256: createHash("sha256").update(bytes).digest("hex"),
});
async function start(id: string, bytes: Uint8Array, change: object = {}, origin?: string) {
  const response = await begin(post("/api/uploads", { ...facts(id, bytes), ...change }, origin));
  return { status: response.status, ...(await response.json()) };
}
async function end(id: string, origin?: string) {
  const response = await finish(post(`/api/uploads/${id}`, {}, origin), { params: Promise.resolve({ id }) });
  return { status: response.status, ...(await response.json()) };
}
const put = (uploadTo: string, bytes: Uint8Array) => files.put(uploadTo.split("/upload/")[1], bytes, "");
const newId = () => crypto.randomUUID();
const isEmpty = async () => (await db.$count(schema.files)) + (await db.$count(schema.transactions)) + files.stored.size === 0;

test("a bill sent from the web becomes one entry, however often a step is repeated", async () => {
  const id = newId();
  const photo = await makePhoto();
  const { uploadTo, mediaType } = await start(id, photo);
  expect(uploadTo).toContain(`${shop.businessId}/web/${id}.png`);
  expect(mediaType).toBe("image/png");
  expect((await start(id, photo)).uploadTo).toBe(uploadTo);
  await put(uploadTo, photo);
  const first = await end(id);
  expect(first).toMatchObject({ status: 200, entry: { amount: "1,284.00", check: null }, duplicateOf: null });
  expect(await end(id)).toEqual(first);
  expect(readBill).toHaveBeenCalledOnce();
  // It has cost something.
  expect(alertNow).toHaveBeenCalled();
  expect(await db.select().from(schema.transactions)).toMatchObject([
    { id: first.entry.id, sourceChannel: "web", sourceMessageId: id, createdBy: shop.userId },
  ]);
});

test("the same bill again points to the first one", async () => {
  const photo = await makePhoto();
  const [one, two] = [newId(), newId()];
  for (const id of [one, two]) await put((await start(id, photo)).uploadTo, photo);
  const first = await end(one);
  expect(await end(two)).toMatchObject({ duplicateOf: { id: first.entry.id } });
});

test("a file that was cut off leaves nothing behind", async () => {
  const id = newId();
  const photo = await makePhoto();
  await put((await start(id, photo)).uploadTo, photo.slice(0, -5));
  expect(await end(id)).toMatchObject({ problem: expect.stringContaining("ไม่ครบ"), again: true });
  expect(await isEmpty()).toBe(true);
  // Nothing was sent at all.
  await start(id, photo);
  expect(await end(id)).toMatchObject({ again: true });
  expect(await isEmpty()).toBe(true);
});

test("only pictures and PDFs up to 10 MB begin", async () => {
  const photo = await makePhoto();
  const TEN_MB = 10 * 1024 * 1024;
  expect(await start(newId(), photo, { size: TEN_MB })).toHaveProperty("uploadTo");
  expect(await start(newId(), photo, { size: TEN_MB + 1 })).toMatchObject({ problem: expect.stringContaining("10 MB"), again: false });
  expect(await start(newId(), new TextEncoder().encode("MZ a renamed program"))).toMatchObject({ problem: expect.any(String), again: false });
  for (const wrong of [{ id: "../x" }, { size: 0 }, { sha256: "x" }, { head: 5 }]) {
    expect((await start(newId(), photo, wrong)).status).toBe(400);
  }
});

test("a program behind the name and the first letters of a picture is refused", async () => {
  const id = newId();
  const program = new TextEncoder().encode("MZ a program");
  const { uploadTo } = await start(id, await makePhoto(), { sha256: facts(id, program).sha256, size: program.length });
  await put(uploadTo, program);
  result = { ok: false, reason: "unsupported_type", usage: null, detail: null };
  expect(await end(id)).toMatchObject({ problem: expect.any(String), again: false });
  expect(await isEmpty()).toBe(true);
});

describe("who may not add", () => {
  test("a suspended or closed account, at both steps", async () => {
    const photo = await makePhoto();
    const id = newId();
    await put((await start(id, photo)).uploadTo, photo);
    const status = (value: "active" | "suspended") =>
      db.update(schema.users).set({ status: value }).where(eq(schema.users.id, shop.userId));
    await status("suspended");
    expect((await start(newId(), photo)).status).toBe(403);
    expect((await end(id)).status).toBe(403);
    await status("active");
    await db.update(schema.businesses).set({ deleteAfter: new Date("2099-01-04T17:00:00Z") });
    expect((await start(newId(), photo)).status).toBe(403);
    expect((await end(id)).status).toBe(403);
    await db.update(schema.businesses).set({ deleteAfter: null });
    expect(readBill).not.toHaveBeenCalled();
  });

  test("somebody whose quota is used up, at both steps", async () => {
    const photo = await makePhoto();
    const id = newId();
    await put((await start(id, photo)).uploadTo, photo);
    await db.update(schema.businesses).set({ monthlyQuota: 0 });
    expect(await start(newId(), photo)).toMatchObject({ problem: expect.stringContaining("ครบ 0 ใบ") });
    expect(await end(id)).toMatchObject({ problem: expect.stringContaining("ครบ 0 ใบ"), again: false });
    await db.update(schema.businesses).set({ monthlyQuota: 100 });
    expect(await isEmpty()).toBe(true);
    expect(readBill).not.toHaveBeenCalled();
  });

  test("somebody else, a stranger and another site", async () => {
    const photo = await makePhoto();
    const id = newId();
    await put((await start(id, photo)).uploadTo, photo);
    await comeAs(other);
    expect(await end(id)).toMatchObject({ again: true });
    expect(files.stored.size).toBe(1);
    cookie = undefined;
    expect(await start(newId(), photo)).toMatchObject({ status: 401, again: true, login: true });
    expect((await end(id)).status).toBe(401);
    await comeAs(shop);
    expect((await start(newId(), photo, {}, "https://evil.example")).status).toBe(403);
    expect((await end(id, "https://evil.example")).status).toBe(403);
  });
});

test("while the AI is out of order the bill is kept without an amount and costs no quota", async () => {
  result = { ok: false, reason: "ai_unavailable", usage: null, detail: "timeout" };
  const id = newId();
  const photo = await makePhoto();
  await put((await start(id, photo)).uploadTo, photo);
  expect(await end(id)).toMatchObject({ entry: { amount: null, check: expect.any(String) } });
  expect(await db.$count(schema.aiUsage, eq(schema.aiUsage.outcome, "saved"))).toBe(0);
});

describe("requests at the same time", () => {
  /** The AI answers only when it is told to. */
  function slowReader() {
    const answers: (() => void)[] = [];
    readBill.mockImplementation(() => {
      const mine = result;
      return new Promise((resolve) => answers.push(() => resolve(mine)));
    });
    return { answers, begun: (count: number) => vi.waitFor(() => expect(answers).toHaveLength(count)) };
  }
  const sent = async () => {
    const id = newId();
    const photo = await makePhoto();
    await put((await start(id, photo)).uploadTo, photo);
    return id;
  };
  afterEach(() => void readBill.mockImplementation(async () => result));

  test("trying again while the bill is being read neither reads it twice nor loses it", async () => {
    const id = await sent();
    const { answers, begun } = slowReader();
    const first = end(id);
    await begun(1);
    result = { ok: false, reason: "multiple_documents", usage, detail: null };
    expect(await end(id)).toMatchObject({ problem: expect.stringContaining("กำลังอ่าน"), again: true });
    answers[0]();
    expect(await first).toMatchObject({ entry: { amount: "1,284.00" } });
    expect(await end(id)).toMatchObject({ entry: { amount: "1,284.00" } });
    expect(readBill).toHaveBeenCalledOnce();
    expect(files.stored.size).toBe(1);
    expect(await db.$count(schema.aiUsage)).toBe(1);
  });

  test("many at once do not get around the quota", async () => {
    await db.update(schema.businesses).set({ monthlyQuota: 2 });
    const ids = [await sent(), await sent(), await sent()];
    const { answers, begun } = slowReader();
    const two = ids.slice(0, 2).map((id) => end(id));
    await begun(2);
    // One of the two may still turn out to be no bill, so this one is not refused for good.
    expect(await end(ids[2])).toMatchObject({ problem: expect.stringContaining("ใบอื่น"), again: true });
    answers.forEach((answer) => answer());
    await Promise.all(two);
    expect(await end(ids[2])).toMatchObject({ problem: expect.stringContaining("ครบ 2 ใบ"), again: false });
    await db.update(schema.businesses).set({ monthlyQuota: 100 });
    expect(await db.$count(schema.transactions)).toBe(2);
  });

  test("a request that broke does not keep the next one waiting", async () => {
    const id = await sent();
    readBill.mockRejectedValueOnce(new Error("broke"));
    await expect(end(id)).rejects.toThrow("broke");
    expect(await end(id)).toMatchObject({ entry: { amount: "1,284.00" } });
  });
});
