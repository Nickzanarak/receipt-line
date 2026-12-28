import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReadResult } from "@/bill/read-bill";
import { checkBill } from "@/bill/check-bill";
import { aiUsage, businesses, files as fileRows, transactions } from "@/db/schema";
import { type TakeDeps, takeBill } from "@/entries/take-bill";
import { sampleRaw } from "../../tests/helpers/bill-reader";
import { makePhoto } from "../../tests/helpers/chat";
import { addBusiness, createTestDb } from "../../tests/helpers/db";
import { memoryFiles } from "../../tests/helpers/files";

const db = await createTestDb();
const shop = await addBusiness(db, "shop");
const files = memoryFiles();
const usage = { model: "gpt-6-luna", inputTokens: 7000, outputTokens: 260, ms: 2900 };
const raw = sampleRaw();
raw.fields.docDate = { text: "2026-12-26", clarity: "clear" };
const good = (): ReadResult => ({
  ok: true,
  bill: checkBill(raw, { today: "2026-12-27", ownNames: [], ownTaxIds: [], categories: { expense: ["อื่นๆ"], income: ["อื่นๆ"] } }),
  usage,
});
const failed = (reason: Extract<ReadResult, { ok: false }>["reason"]): ReadResult => ({ ok: false, reason, usage, detail: null });
let result: ReadResult;
const readBill = vi.fn<TakeDeps["readBill"]>(async () => result);
const deps: TakeDeps = { db, files, readBill };

let messages = 0;
const take = (load: Parameters<typeof takeBill>[3], options: { lastTry?: boolean; messageId?: string } = {}) =>
  takeBill(deps, shop, { channel: "web", messageId: options.messageId ?? `m${++messages}`, at: Date.now() }, load, {
    lastTry: options.lastTry ?? true,
  });

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [transactions, fileRows, aiUsage]) await db.delete(table);
  files.stored.clear();
  readBill.mockClear();
  result = good();
});
const isEmpty = async () => (await db.$count(fileRows)) + (await db.$count(transactions)) + files.stored.size === 0;

test("a bill is kept, read and saved", async () => {
  const photo = await makePhoto();
  expect(await take(async () => photo)).toMatchObject({ kind: "saved", entry: { status: "saved" }, duplicateOf: null });
  expect(files.stored.size).toBe(1);
});

test("the same bill again is not read again", async () => {
  const photo = await makePhoto();
  const first = await take(async () => photo);
  const second = await take(async () => photo);
  expect(second).toMatchObject({ kind: "saved", entry: { deleted: true }, duplicateOf: { id: first.kind === "saved" && first.entry.id } });
  expect(readBill).toHaveBeenCalledOnce();
});

test("a file that nobody can read as a bill is not kept", async () => {
  result = failed("not_financial");
  expect(await take(makePhoto)).toEqual({ kind: "refused", why: "not_financial" });
  expect(await take(async () => new TextEncoder().encode("MZ program"))).toEqual({ kind: "refused", why: "unsupported_type" });
  expect(await take(async () => "too_large")).toEqual({ kind: "refused", why: "too_large" });
  expect(await take(async () => "gone")).toEqual({ kind: "gone" });
  expect(await take(async () => "not_found")).toEqual({ kind: "not_found" });
  expect(await isEmpty()).toBe(true);
});

describe("while the AI is out of order", () => {
  beforeEach(() => {
    result = failed("ai_unavailable");
  });

  test("the bill waits, and a later try finds it stored", async () => {
    const photo = await makePhoto();
    expect(await take(async () => photo, { lastTry: false, messageId: "x" })).toEqual({ kind: "later", reason: "ai_unavailable" });
    expect(await db.$count(transactions)).toBe(0);
    result = good();
    const load = vi.fn(async () => photo);
    expect(await take(load, { messageId: "x" })).toMatchObject({ kind: "saved", entry: { status: "saved" } });
    expect(load).not.toHaveBeenCalled();
  });

  test("the last try keeps it without an amount", async () => {
    expect(await take(makePhoto)).toMatchObject({ kind: "saved", entry: { status: "incomplete", total: null } });
  });
});

test("nothing is loaded once the quota is used up", async () => {
  await db.update(businesses).set({ monthlyQuota: 0 });
  const load = vi.fn(makePhoto);
  expect(await take(load)).toMatchObject({ kind: "limit", limits: { reached: "quota", quota: 0 } });
  expect(load).not.toHaveBeenCalled();
  await db.update(businesses).set({ monthlyQuota: 100 });
});

describe("how much of the quota is used", () => {
  const used = (count: number) =>
    db.insert(aiUsage).values(
      Array.from({ length: count }, () => ({
        businessId: shop.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1, outcome: "saved",
      })),
    );
  const marks = (count: number) =>
    Promise.all(Array.from({ length: count }, async () => take(makePhoto))).then((all) =>
      all.map((taken) => (taken.kind === "saved" ? (taken.mark?.used ?? null) : taken.kind)),
    );

  test("is said once at 80%, also when bills come together, and once more with the last one", async () => {
    await used(78);
    expect((await marks(3)).toSorted()).toEqual([80, null, null]);
    await used(18);
    expect(await marks(1)).toEqual([100]);
    expect(await marks(1)).toEqual(["limit"]);
  });

  test("is not said of a bill that does not count", async () => {
    await used(79);
    result = failed("ai_could_not_read");
    expect(await marks(1)).toEqual([null]);
  });
});
