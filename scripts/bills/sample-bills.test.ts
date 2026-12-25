import { describe, expect, test } from "vitest";
import { checkBill } from "@/bill/check-bill";
import { isValidThaiTaxId } from "@/lib/tax-id";
import { billHtml } from "./bill-html";
import { SAMPLE_CONTEXT, sampleBills } from "./sample-bills";

const bills = sampleBills();
const readable = bills.filter(({ label }) => label.expect === "bill");

test("there are 60 different files, a third for tuning, spread over every group", () => {
  expect(new Set(bills.map(({ label }) => label.file)).size).toBe(60);
  expect(bills.filter(({ label }) => label.set === "tune")).toHaveLength(20);
  for (const group of new Set(bills.map(({ label }) => label.group))) {
    const sets = bills.filter(({ label }) => label.group === group).map(({ label }) => label.set);
    expect(new Set(sets), group).toEqual(new Set(["tune", "holdout"]));
  }
});

test("every run makes the same bills", () => {
  expect(sampleBills()).toEqual(bills);
});

test("tax IDs are well formed but use a province code that does not exist", () => {
  const ids = readable.flatMap(({ label }) => label.truth?.vendorTaxId ?? []);
  expect(ids.length).toBeGreaterThan(20);
  for (const id of ids) {
    expect(isValidThaiTaxId(id), id).toBe(true);
    expect(id).toMatch(/^099/);
  }
});

describe("an AI that copies perfectly gets the right answer from our checks", () => {
  test.each(readable.map((bill) => [bill.label.file, bill] as const))("%s", (_file, bill) => {
    const { docNumber, ...truth } = bill.label.truth!;
    const checked = checkBill(bill.raw, SAMPLE_CONTEXT);
    expect(checked).toMatchObject(truth);
    if (docNumber !== null) expect(checked.docNumber).toBe(docNumber);
    expect(checked.doubts).toEqual(bill.doubts);
  });
});

describe("the picture shows what the AI is expected to copy", () => {
  test.each(readable.map((bill) => [bill.label.file, bill] as const))("%s", (_file, bill) => {
    const text = billHtml(bill)
      .replace(/<(style|svg)[\s\S]*?<\/\1>/g, "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ");
    for (const [name, field] of Object.entries(bill.raw.fields)) {
      if (field.text !== null) expect(text, name).toContain(field.text);
    }
  });
});
