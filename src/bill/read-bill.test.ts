import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, test, vi } from "vitest";
import { costUsd } from "@/bill/pricing";
import { readBill } from "@/bill/read-bill";
import { createBillReader } from "@/bill/readers";
import {
  BillReadError,
  type BillReader,
  type RawBill,
  type ReadErrorCode,
  type Usage,
} from "@/bill/types";
import { ctx, sampleRaw, scriptedFetch } from "../../tests/helpers/bill-reader";

const usage: Usage = { model: "gpt-6-luna", inputTokens: 1000, outputTokens: 200, ms: 5 };

const jpeg = () =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: "white" } }).jpeg().toBuffer();

async function pdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage();
  return doc.save();
}

const answers = (change: Partial<RawBill> = {}) => ({
  read: vi.fn<BillReader["read"]>(async () => ({ raw: { ...sampleRaw(), ...change }, usage })),
});
const fails = (error: Error): BillReader => ({ read: () => Promise.reject(error) });

test("a photo becomes a checked bill, through a real reader", async () => {
  const raw = sampleRaw();
  raw.fields.docDate = { text: "24/12/2569", clarity: "clear" };
  const { fetch, sent } = scriptedFetch({
    body: {
      choices: [{ index: 0, finish_reason: "stop", message: { content: JSON.stringify(raw) } }],
      usage: { prompt_tokens: 6000, completion_tokens: 600 },
    },
  });
  const reader = createBillReader({
    env: { BILL_MODEL: "gpt-6-luna", BILL_EFFORT: "none", OPENAI_API_KEY: "k" },
    fetch,
  });

  const result = await readBill(await jpeg(), ctx, reader);

  expect(sent).toHaveLength(1);
  if (!result.ok) throw new Error(result.reason);
  expect(result.bill).toMatchObject({ status: "saved", total: 128400, docDate: "2026-12-24" });
  expect(costUsd(result.usage)).toBeCloseTo(0.0009, 10);
});

describe("rejected before the AI is paid", () => {
  test.each<[string, () => Promise<Uint8Array>]>([
    ["pdf_too_long", () => pdf(6)],
    ["unsupported_type", async () => new TextEncoder().encode("hello")],
  ])("%s", async (reason, bytes) => {
    const reader = answers();
    expect(await readBill(await bytes(), ctx, reader)).toEqual({
      ok: false,
      reason,
      usage: null,
      detail: null,
    });
    expect(reader.read).not.toHaveBeenCalled();
  });
});

describe("rejected after reading, with the cost", () => {
  test.each<[string, Partial<RawBill>]>([
    ["not_financial", { isFinancial: false }],
    ["not_financial", { isFinancial: false, documentCount: 2 }],
    ["multiple_documents", { documentCount: 2 }],
  ])("%s %j", async (reason, change) => {
    expect(await readBill(await jpeg(), ctx, answers(change))).toEqual({
      ok: false,
      reason,
      usage,
      detail: null,
    });
  });
});

describe("when the AI fails", () => {
  test("says so, keeps the cost and the reason for our log", async () => {
    const reader = fails(new BillReadError("gpt-6-luna", "api", usage, "HTTP 500"));
    expect(await readBill(await jpeg(), ctx, reader)).toEqual({
      ok: false,
      reason: "ai_unavailable",
      usage,
      detail: "gpt-6-luna: api (HTTP 500)",
    });
  });

  test.each<[ReadErrorCode, string]>([
    ["timeout", "ai_unavailable"],
    ["api", "ai_unavailable"],
    ["refusal", "ai_could_not_read"],
    ["schema", "ai_could_not_read"],
    ["truncated", "ai_could_not_read"],
    ["rejected", "ai_could_not_read"],
  ])("%s is %s, so that only an outage is tried again", async (code, reason) => {
    const reader = fails(new BillReadError("gpt-6-luna", code, usage));
    expect(await readBill(await jpeg(), ctx, reader)).toMatchObject({ ok: false, reason });
  });

  test("a PDF the chosen AI cannot take is an unsupported file, not an outage", async () => {
    const reader = createBillReader({
      env: { BILL_MODEL: "glm-4.6v-flashx", BILL_EFFORT: "none", ZAI_API_KEY: "k" },
      fetch: scriptedFetch().fetch,
    });
    expect(await readBill(await pdf(1), ctx, reader)).toMatchObject({
      ok: false,
      reason: "unsupported_type",
      usage: null,
    });
  });

  test("a mistake in our own code is not hidden", async () => {
    const bug = new TypeError("bug");
    await expect(readBill(await jpeg(), ctx, fails(bug))).rejects.toBe(bug);
  });
});
