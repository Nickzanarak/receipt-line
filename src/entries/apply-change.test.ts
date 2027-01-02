import { describe, expect, test } from "vitest";
import { applyChange, type Changeable, gapOf } from "@/entries/apply-change";

/** A tax invoice: 1,200 + 84 VAT = 1,284. */
const invoice: Changeable = {
  status: "saved",
  direction: "expense",
  kind: "tax_invoice",
  docDate: "2026-12-24",
  vendorName: "บริษัท ทดสอบ จำกัด",
  vendorTaxId: null,
  branch: null,
  description: "ผัก",
  docNumber: "INV-1",
  subtotal: 120000,
  discount: null,
  vat: 8400,
  wht: null,
  total: 128400,
  currency: "THB",
  paid: true, dueDate: null,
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

describe("the other amounts", () => {
  const mismatch = { field: "vat", why: "sum_mismatch" };

  test.each([
    [{ subtotal: 110000 }],
    [{ discount: 10000 }],
    [{ vat: 4800 }],
    [{ wht: 3600 }],
  ])("that no longer add up are saved with a warning: %o", (change) => {
    expect(apply(change)).toMatchObject({ ...change, total: 128400, status: "needs_review", doubts: [mismatch] });
  });

  test("changed together so that they add up raise no questions", () => {
    expect(apply({ discount: 20000, vat: 7000, wht: 3000, total: 104000 })).toMatchObject({ status: "saved", doubts: [] });
  });

  test("may be a baht off, and no more", () => {
    expect(apply({ subtotal: 120100 })).toMatchObject({ status: "saved" });
    expect(apply({ subtotal: 120101 })).toMatchObject({ status: "needs_review", doubts: [mismatch] });
  });

  test("can be emptied, and then there is nothing to compare", () => {
    expect(apply({ subtotal: null, vat: null })).toMatchObject({ subtotal: null, vat: null, status: "saved" });
    expect(apply({ subtotal: null, vat: 50000 })).toMatchObject({ doubts: [mismatch] });
  });

  test("that add up now take the warning of the bill reader away", () => {
    const doubts: Changeable["doubts"] = [{ field: "total", why: "sum_mismatch" }];
    expect(apply({ subtotal: 120000 }, { subtotal: 99900, status: "needs_review", doubts })).toMatchObject({
      status: "saved",
      doubts: [],
    });
  });

  test("do not settle a total that could not be read clearly", () => {
    const doubts: Changeable["doubts"] = [{ field: "total", why: "unclear" }];
    expect(apply({ vat: 8400 }, { status: "needs_review", doubts })).toMatchObject({ doubts });
  });

  test("do not matter while there is no total", () => {
    const doubts: Changeable["doubts"] = [{ field: "total", why: "missing" }];
    expect(apply({ subtotal: 500 }, { total: null, status: "incomplete", doubts })).toMatchObject({
      status: "incomplete",
      doubts,
    });
  });
});

test("a VAT that is too large stays in doubt until it is looked at", () => {
  const doubts: Changeable["doubts"] = [{ field: "vat", why: "too_large" }];
  const odd: Partial<Changeable> = { subtotal: 100000, vat: 50000, total: 150000, kind: "receipt", status: "needs_review", doubts };
  expect(apply({ discount: 0 }, odd)).toMatchObject({ status: "needs_review", doubts });
  expect(apply({ total: 150000 }, odd)).toMatchObject({ status: "needs_review", doubts });
  expect(apply({ vat: 50000 }, odd)).toMatchObject({ status: "saved", doubts: [] });
  // With this total the same VAT is in order.
  expect(apply({ total: 800000 }, odd)).toMatchObject({ status: "saved", doubts: [] });
});

test("the gap between the amounts and the total is named", () => {
  expect(gapOf({ ...invoice, vat: 4800 })).toBe(-3600);
  expect(gapOf({ ...invoice, vat: 8450 })).toBe(0);
  expect(gapOf({ ...invoice, subtotal: null })).toBe(0);
});
