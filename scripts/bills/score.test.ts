import { describe, expect, test } from "vitest";
import { checkBill, type CheckedBill } from "@/bill/check-bill";
import type { ReadResult } from "@/bill/read-bill";
import type { Label } from "./label";
import { SAMPLE_CONTEXT, sampleBills } from "./sample-bills";
import { passes, scoreRun } from "./score";

const usage = { model: "gpt-6-luna", inputTokens: 6000, outputTokens: 600, ms: 1000 };
const samples = sampleBills();
const labels = samples.map(({ label }) => label);

/** What a run looks like when the AI copies every sample perfectly. */
function perfectRun(): Map<string, ReadResult> {
  return new Map(
    samples.map(({ label, raw }) => [
      label.file,
      label.expect === "bill"
        ? { ok: true, bill: checkBill(raw, SAMPLE_CONTEXT), usage }
        : { ok: false, reason: label.expect, usage, detail: null },
    ]),
  );
}

function change(file: string, bill: Partial<CheckedBill>) {
  const run = perfectRun();
  const result = run.get(file);
  if (!result?.ok) throw new Error(file);
  run.set(file, { ...result, bill: { ...result.bill, ...bill } });
  return scoreRun(labels, run);
}

test("a perfect run passes with full marks", () => {
  const score = scoreRun(labels, perfectRun());
  expect(score).toMatchObject({
    bills: 60,
    outcome: { right: 60, of: 60 },
    total: { right: 56, of: 56 },
    docDate: { right: 56, of: 56 },
    direction: { right: 56, of: 56 },
    docNumber: { right: 13, of: 13 },
    vendorName: { right: 56, of: 56 },
    wrongTotalNoWarning: [],
    needlessWarnings: [],
    failed: [],
    skipped: [],
    medianMs: 1000,
    p95Ms: 1000,
  });
  expect(score.totalByGroup.handwritten).toEqual({ right: 11, of: 11 });
  expect(score.usdPer100).toBeCloseTo(0.09, 10);
  expect(passes(score)).toBe(true);
});

describe("a wrong total", () => {
  test("without a warning is listed and fails the run", () => {
    const score = change("shop_receipt-01.jpg", { total: 1 });
    expect(score.total).toEqual({ right: 55, of: 56 });
    expect(score.totalByGroup.shop_receipt).toEqual({ right: 13, of: 14 });
    expect(score.wrongTotalNoWarning).toEqual(["shop_receipt-01.jpg"]);
    expect(passes(score)).toBe(false);
  });

  test("with a warning on the total is a mistake the customer can see", () => {
    const score = change("shop_receipt-01.jpg", {
      total: 1,
      status: "needs_review",
      doubts: [{ field: "total", why: "sum_mismatch" }],
    });
    expect(score.total.right).toBe(55);
    expect(score.wrongTotalNoWarning).toEqual([]);
    expect(passes(score)).toBe(true);
  });

  test("with a warning on another field is still listed", () => {
    const score = change("shop_receipt-01.jpg", {
      total: 1,
      doubts: [{ field: "docDate", why: "unclear" }],
    });
    expect(score.wrongTotalNoWarning).toEqual(["shop_receipt-01.jpg"]);
  });

  test("includes a number made up for a total nobody can read", () => {
    expect(change("special-07.jpg", { total: 90500, doubts: [] }).wrongTotalNoWarning).toEqual([
      "special-07.jpg",
    ]);
  });

  test("does not include a total left blank, because the customer is asked", () => {
    const score = change("shop_receipt-01.jpg", { total: null, status: "incomplete" });
    expect(score.total.right).toBe(55);
    expect(score.wrongTotalNoWarning).toEqual([]);
  });
});

test.each([
  ["บริษัท เมฆขาวซัพพลาย จำกัด", 56],
  ["บริษัทเมฆขาวซัพพลาย จำกัด", 56], // spacing does not matter
  ["บริษัท เมมขาวซัพพลาย จำกัด", 55],
  [null, 55],
])("the seller on tax_invoice-01 read as %j gives %i right", (vendorName, right) => {
  expect(change("tax_invoice-01.jpg", { vendorName }).vendorName).toEqual({ right, of: 56 });
});

test.each([
  ["ร้านป้าแจ๋ว", 56],
  ["ป้าแจ๋ว", 56], // the form prints "ร้าน" in front of the name
  ["ร้าน ร้านป้าแจ๋ว", 55],
])("the seller on handwritten-01 read as %j gives %i right", (vendorName, right) => {
  expect(change("handwritten-01.jpg", { vendorName }).vendorName).toEqual({ right, of: 56 });
});

test("a correct bill that is flagged anyway counts as a needless warning", () => {
  const score = change("shop_receipt-01.jpg", { doubts: [{ field: "docDate", why: "unclear" }] });
  expect(score.needlessWarnings).toEqual(["shop_receipt-01.jpg"]);
});

test("a bill the AI did not read is wrong everywhere", () => {
  const run = perfectRun();
  run.set("tax_invoice-01.jpg", { ok: false, reason: "ai_unavailable", usage: null, detail: "x" });
  expect(scoreRun(labels, run)).toMatchObject({
    outcome: { right: 59 },
    total: { right: 55 },
    vendorTaxId: { right: scoreRun(labels, perfectRun()).vendorTaxId.of - 1 },
    failed: ["tax_invoice-01.jpg"],
  });
});

test("something that is not a bill but is saved as one is listed", () => {
  const run = perfectRun();
  run.set("special-01.jpg", run.get("shop_receipt-01.jpg")!);
  const score = scoreRun(labels, run);
  expect(score.outcome.right).toBe(59);
  expect(score.failed).toEqual(["special-01.jpg"]);
});

test("a PDF is left out when the provider takes no PDFs", () => {
  const run = perfectRun();
  run.set("tax_invoice-12.pdf", {
    ok: false,
    reason: "unsupported_type",
    usage: null,
    detail: null,
  });
  expect(scoreRun(labels, run)).toMatchObject({
    bills: 59,
    total: { right: 55, of: 55 },
    skipped: ["tax_invoice-12.pdf"],
  });
});

test("a slow run does not pass", () => {
  const run = perfectRun();
  for (const [file, result] of [...run].slice(0, 4)) {
    run.set(file, { ...result, usage: { ...usage, ms: 41_000 } } as ReadResult);
  }
  const score = scoreRun(labels, run);
  expect(score).toMatchObject({ medianMs: 1000, p95Ms: 41_000 });
  expect(passes(score)).toBe(false);
});

test("a bill without a result is a mistake in the run", () => {
  const [first] = labels as [Label];
  expect(() => scoreRun([first], new Map())).toThrow(first.file);
});
