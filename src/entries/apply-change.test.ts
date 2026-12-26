import { describe, expect, test } from "vitest";
import { applyChange, type Changeable } from "@/entries/apply-change";

/** A tax invoice: 1,200 + 84 VAT = 1,284. */
const invoice: Changeable = {
  status: "saved",
  direction: "expense",
  kind: "tax_invoice",
  docDate: "2026-12-24",
  vendorName: "บริษัท ทดสอบ จำกัด",
  description: "ผัก",
  docNumber: "INV-1",
  subtotal: 120000,
  discount: null,
  vat: 8400,
  wht: null,
  total: 128400,
  currency: "THB",
  paid: true,
  doubts: [],
};
const apply = (change: Parameters<typeof applyChange>[1], entry: Partial<Changeable> = {}) =>
  applyChange({ ...invoice, ...entry }, change);

describe("what the customer says", () => {
  test("is certain, so its doubt goes", () => {
    const doubts: Changeable["doubts"] = [
      { field: "docNumber", why: "unclear" },
      { field: "docDate", why: "missing" },
    ];
    const first = apply({ docNumber: "INV-2" }, { status: "needs_review", doubts });
    expect(first).toMatchObject({ docNumber: "INV-2", status: "needs_review", doubts: [doubts[1]] });
    expect(applyChange(first, { docDate: "2026-12-20" })).toMatchObject({ status: "saved", doubts: [] });
  });

  test("also when it repeats what was there", () => {
    const doubts: Changeable["doubts"] = [{ field: "total", why: "unclear" }];
    expect(apply({ total: 128400 }, { status: "needs_review", doubts })).toMatchObject({
      status: "saved",
      doubts: [],
      subtotal: 120000,
    });
  });

  test("about the direction settles a refund", () => {
    const doubts: Changeable["doubts"] = [{ field: "direction", why: "refund" }];
    expect(apply({ direction: "income" }, { status: "needs_review", doubts })).toMatchObject({
      direction: "income",
      status: "saved",
    });
  });
});

describe("a new amount", () => {
  test("completes a bill in foreign money", () => {
    const entry: Partial<Changeable> = {
      kind: "receipt",
      status: "incomplete",
      total: null,
      vat: null,
      subtotal: null,
      currency: "USD",
      doubts: [{ field: "currency", why: "foreign_currency" }],
    };
    expect(apply({ total: 160000 }, entry)).toMatchObject({
      total: 160000,
      currency: "THB",
      status: "saved",
      doubts: [],
    });
  });

  test("that no longer fits the VAT of a tax invoice says so", () => {
    expect(apply({ total: 124800 })).toMatchObject({
      total: 124800,
      subtotal: null,
      vat: 8400,
      status: "needs_review",
      doubts: [{ field: "vat", why: "sum_mismatch" }],
    });
  });

  test("that fits the VAT leaves everything in order", () => {
    // The AI had misread the total. 8400 is 7% of 120000.
    expect(apply({ total: 128400 }, { total: 928400, status: "needs_review", doubts: [{ field: "total", why: "sum_mismatch" }] })).toMatchObject({
      status: "saved",
      doubts: [],
      subtotal: 120000,
    });
  });

  test("smaller than the VAT is noticed on every kind of bill", () => {
    expect(apply({ total: 5000 }, { kind: "receipt" })).toMatchObject({
      doubts: [{ field: "vat", why: "sum_mismatch" }],
    });
  });

  test("corrected a second time takes the warning away again", () => {
    expect(applyChange(apply({ total: 124800 }), { total: 128400 })).toMatchObject({ status: "saved", doubts: [] });
  });

  test("does not settle a VAT that could not be read", () => {
    const doubts: Changeable["doubts"] = [{ field: "vat", why: "missing" }];
    expect(apply({ total: 99900 }, { vat: null, subtotal: null, status: "needs_review", doubts })).toMatchObject({
      status: "needs_review",
      doubts,
    });
  });

  test("on a bill without VAT raises no questions", () => {
    expect(apply({ total: 9900 }, { kind: "cash_bill", vat: null, subtotal: null })).toMatchObject({ status: "saved", doubts: [] });
  });
});

test("the entry that was given stays as it was", () => {
  const before = structuredClone(invoice);
  apply({ total: 1 });
  expect(invoice).toEqual(before);
});
