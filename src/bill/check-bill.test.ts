import { describe, expect, test } from "vitest";
import { checkBill } from "@/bill/check-bill";
import type { Clarity, FieldName, RawBill, ReadContext } from "@/bill/types";
import { ctx as baseCtx, sampleRaw } from "../../tests/helpers/bill-reader";

const ctx: ReadContext = {
  ...baseCtx,
  ownNames: ["สมชาย ใจดี", "บริษัท กาแฟดี จำกัด"],
  ownTaxIds: ["0105561000003"],
};

type FieldChange = string | null | [text: string | null, clarity: Clarity];
type Change = Partial<Omit<RawBill, "fields">> & { fields?: Partial<Record<FieldName, FieldChange>> };

function bill(base: RawBill, { fields = {}, ...rest }: Change): RawBill {
  const changed = structuredClone({ ...base, ...rest });
  for (const [name, change] of Object.entries(fields)) {
    const [text, clarity] = Array.isArray(change)
      ? change
      : [change, change === null ? "absent" : "clear"];
    changed.fields[name as FieldName] = { text, clarity } as RawBill["fields"][FieldName];
  }
  return changed;
}

const TAX_INVOICE = bill(sampleRaw(), {
  kind: "tax_invoice",
  fields: {
    docDate: "24/12/2569",
    vendorName: "บริษัท ขายส่ง จำกัด",
    vendorTaxId: "0107542000011",
    docNumber: "INV-001",
    subtotal: "1,200.00",
    vat: "84.00",
    total: "1,284.00",
  },
});
const SLIP = bill(sampleRaw(), {
  kind: "transfer_slip",
  fields: {
    docDate: "24 ธ.ค. 69",
    vendorName: "ธนาคารตัวอย่าง",
    payerName: "นาย มานะ ข***",
    payeeName: "ร้านข้าวแกง",
    slipRef: "REF123",
    total: "500.00",
  },
});

const taxInvoice = (change: Change = {}) => checkBill(bill(TAX_INVOICE, change), ctx);
const slip = (change: Change = {}) => checkBill(bill(SLIP, change), ctx);

test("a correct tax invoice is saved as it is", () => {
  expect(taxInvoice()).toEqual({
    status: "saved",
    direction: "expense",
    kind: "tax_invoice",
    handwritten: false,
    docDate: "2026-12-24",
    vendorName: "บริษัท ขายส่ง จำกัด",
    vendorTaxId: "0107542000011",
    branch: null,
    docNumber: "INV-001",
    description: "อาหารกลางวัน",
    category: "ค่าอาหาร",
    subtotal: 120000,
    discount: null,
    vat: 8400,
    wht: null,
    total: 128400,
    currency: "THB",
    originalTotalText: null,
    slipRef: null,
    hasTaxInvoice: true,
    doubts: [],
  });
});

describe("total", () => {
  test("must match the other amounts", () => {
    expect(taxInvoice({ fields: { total: "1,384.00" } })).toMatchObject({
      status: "needs_review",
      total: 138400,
      doubts: [{ field: "total", why: "sum_mismatch" }],
    });
  });

  test.each([
    ["1,285.00", "saved"],
    ["1,285.01", "needs_review"],
    ["1,283.00", "saved"],
    ["1,282.99", "needs_review"],
  ])("may be one baht off from rounding: %s is %s", (total, status) => {
    expect(taxInvoice({ fields: { total } }).status).toBe(status);
  });

  test("counts discount and withholding, printed with or without a minus", () => {
    for (const [discount, wht] of [
      ["50.00", "30.00"],
      ["-50.00", "-30.00"],
    ]) {
      expect(taxInvoice({ fields: { discount, wht, total: "1,204.00" } })).toMatchObject({
        status: "saved",
        discount: 5000,
        wht: 3000,
      });
    }
  });

  test("is kept but flagged when unclear", () => {
    expect(taxInvoice({ fields: { total: ["1,284.00", "unclear"] } })).toMatchObject({
      status: "needs_review",
      total: 128400,
      doubts: [{ field: "total", why: "unclear" }],
    });
  });

  test.each<[string, FieldChange]>([
    ["absent", null],
    ["not a number", "1,2?4.00"],
    ["blank", "  "],
    ["called absent although there is text", ["1,284.00", "absent"]],
  ])("is asked for when %s", (_name, total) => {
    expect(taxInvoice({ fields: { total } })).toMatchObject({
      status: "incomplete",
      total: null,
      doubts: [{ field: "total", why: "missing" }],
    });
  });

  test.each(["0.00", "-100.00"])("must be more than zero: %s", (total) => {
    const checked = checkBill(bill(sampleRaw(), { fields: { docDate: "24/12/2569", total } }), ctx);
    expect(checked).toMatchObject({
      status: "needs_review",
      doubts: [{ field: "total", why: "not_positive" }],
    });
  });

  test.each<[string, Change["fields"]]>([
    ["there is no subtotal", { subtotal: null }],
    ["the subtotal is unclear", { subtotal: ["1,200.00", "unclear"] }],
    ["withholding is printed as a rate", { wht: "3%" }],
  ])("is compared with VAT on a tax invoice when %s", (_name, fields) => {
    expect(taxInvoice({ fields: { ...fields, total: "1,384.00" } })).toMatchObject({
      status: "needs_review",
      doubts: [{ field: "total", why: "sum_mismatch" }],
    });
  });

  test("is fine without a subtotal when VAT is 7/107 of it", () => {
    expect(taxInvoice({ fields: { subtotal: null } }).status).toBe("saved");
  });

  test("in Thai digits is always shown, because the AI misreads them without noticing", () => {
    const cashBill = (total: string) =>
      checkBill(
        bill(sampleRaw(), { kind: "cash_bill", fields: { docDate: "24/12/2569", subtotal: total, total } }),
        ctx,
      );
    expect(cashBill("๑,๙๕๐.-")).toMatchObject({
      status: "needs_review",
      total: 195000,
      doubts: [{ field: "total", why: "unclear" }],
    });
    expect(cashBill("1,950.-").status).toBe("saved");
  });

  test("in Thai digits needs no check when VAT confirms it", () => {
    expect(taxInvoice({ fields: { total: "๑,๒๘๔.๐๐" } }).status).toBe("saved");
  });

  test("is not compared when another amount could not be read", () => {
    const checked = checkBill(
      bill(TAX_INVOICE, {
        kind: "receipt",
        fields: { discount: ["5?", "unclear"], total: "1,234.00" },
      }),
      ctx,
    );
    expect(checked).toMatchObject({ status: "saved", discount: null });
  });
});

describe("prices that already include VAT", () => {
  const included = (fields: Change["fields"]) =>
    taxInvoice({
      kind: "short_tax_invoice",
      fields: { subtotal: "1,284.00", vat: "84.00", total: "1,284.00", ...fields },
    });

  test("are accepted, and the subtotal is stored before VAT", () => {
    expect(included({})).toMatchObject({
      status: "saved",
      subtotal: 120000,
      vat: 8400,
      total: 128400,
      hasTaxInvoice: false,
    });
  });

  test("work with a discount", () => {
    // 1,284 - 214 = 1,070, of which 70 is VAT
    expect(included({ discount: "214.00", vat: "70.00", total: "1,070.00" })).toMatchObject({
      status: "saved",
      subtotal: 121400,
      total: 107000,
    });
  });

  test("are accepted when only some goods carry VAT", () => {
    // 1,000 in total, of which 535 is taxed at 7/107
    expect(included({ subtotal: "1,000.00", vat: "35.00", total: "1,000.00" })).toMatchObject({
      status: "saved",
      subtotal: 96500,
    });
  });

  test("are still compared with the total", () => {
    expect(included({ subtotal: "1,000.00", vat: "35.00", total: "1,100.00" })).toMatchObject({
      status: "needs_review",
      doubts: [{ field: "total", why: "sum_mismatch" }],
    });
  });

  test("do not hide a subtotal copied into the total", () => {
    expect(taxInvoice({ fields: { total: "1,200.00" } })).toMatchObject({
      status: "needs_review",
      subtotal: 120000,
      doubts: [{ field: "total", why: "sum_mismatch" }],
    });
  });
});

describe("charges on top of the goods", () => {
  test.each([
    ["service", "1,000.00", "100.00", "1,100.00", 110000],
    ["delivery", "250.00", "40.00", "290.00", 29000],
    ["a deposit already paid", "1,000.00", "-300.00", "700.00", 70000],
  ])("%s is part of the stored subtotal", (_name, subtotal, otherCharges, total, stored) => {
    const fields = { subtotal, otherCharges, vat: null, total };
    expect(taxInvoice({ kind: "receipt", fields })).toMatchObject({
      status: "saved",
      subtotal: stored,
    });
  });

  test("are added only once when the printed subtotal includes them", () => {
    const fields = { subtotal: "1,100.00", otherCharges: "100.00", vat: "77.00", total: "1,177.00" };
    expect(taxInvoice({ fields })).toMatchObject({ status: "saved", subtotal: 110000 });
  });

  test("do not excuse a wrong total", () => {
    const fields = { subtotal: "1,000.00", otherCharges: "100.00", vat: null, total: "1,200.00" };
    expect(taxInvoice({ kind: "receipt", fields }).doubts).toEqual([
      { field: "total", why: "sum_mismatch" },
    ]);
  });
});

describe("a tax invoice where only some goods carry VAT", () => {
  // 465 without VAT, and 500 + 35 VAT
  const mixed = { untaxed: "465.00", vat: "35.00", total: "1,000.00" };

  test.each(["500.00", "965.00", "1,000.00", null])("is accepted with subtotal %s", (subtotal) => {
    const checked = taxInvoice({ fields: { ...mixed, subtotal } });
    expect(checked).toMatchObject({ status: "saved", vat: 3500, total: 100000 });
    expect(checked.subtotal).toBe(subtotal === null ? null : 96500);
  });

  test("is still compared with the total", () => {
    expect(taxInvoice({ fields: { ...mixed, subtotal: "500.00", total: "1,100.00" } }).doubts).toEqual([
      { field: "total", why: "sum_mismatch" },
    ]);
  });
});

describe("a VAT above 7%", () => {
  test.each<[string, Change]>([
    ["a service charge", { fields: { subtotal: "1,000.00", vat: "100.00", total: "1,100.00" } }],
    ["a slipped decimal point", { fields: { subtotal: null, vat: "840.00" } }],
    ["the total itself", { fields: { subtotal: null, vat: "1,284.00" } }],
    ["any other document", { kind: "short_tax_invoice", fields: { subtotal: null, vat: "840.00" } }],
  ])("is flagged: %s", (_name, change) => {
    const checked = taxInvoice(change);
    expect(checked.status).toBe("needs_review");
    expect(checked.doubts).toEqual([{ field: "vat", why: "too_large" }]);
  });

  test("is fine when a voucher is taken off after VAT", () => {
    // 1,200 + VAT 84 = 1,284, paid with a 200 voucher
    expect(taxInvoice({ fields: { discount: "200.00", total: "1,084.00" } }).status).toBe("saved");
  });
});

describe("a credit note", () => {
  const amounts = { subtotal: "1,000.00", vat: "70.00", total: "1,070.00" };
  const minus = { subtotal: "-1,000.00", vat: "-70.00", total: "-1,070.00" };

  test.each([amounts, minus])("is money back, never claims VAT and is always shown", (fields) => {
    expect(taxInvoice({ kind: "credit_note", fields })).toMatchObject({
      status: "needs_review",
      direction: "income",
      hasTaxInvoice: false,
      subtotal: 100000,
      vat: 7000,
      total: 107000,
      doubts: [{ field: "direction", why: "refund" }],
    });
  });

  test("from the owner's own business is money out", () => {
    const fields = { ...amounts, vendorName: "บจก. กาแฟดี" };
    expect(taxInvoice({ kind: "credit_note", fields })).toMatchObject({
      direction: "expense",
      doubts: [{ field: "direction", why: "refund" }],
    });
  });
});

test("a document of an unknown kind is always shown", () => {
  expect(taxInvoice({ kind: "other" })).toMatchObject({
    status: "needs_review",
    doubts: [{ field: "direction", why: "unknown_kind" }],
  });
});

test("a service charge we have no field for is not an error when VAT confirms the total", () => {
  // food 1,000 + service 100 = 1,100, plus VAT 77
  const fields = { subtotal: "1,000.00", vat: "77.00", total: "1,177.00" };
  expect(taxInvoice({ fields })).toMatchObject({ status: "saved", subtotal: 110000 });
  expect(taxInvoice({ fields: { ...fields, total: "1,171.00" } })).toMatchObject({
    status: "needs_review",
    doubts: [{ field: "total", why: "sum_mismatch" }],
  });
});

describe("a negative VAT", () => {
  // The AI took the discount on the next line for the VAT.
  const swapped = { subtotal: "1,000.00", vat: "-100.00", total: "900.00" };

  test.each(["tax_invoice", "short_tax_invoice", "receipt"] as const)(
    "is asked for and never stored: %s",
    (kind) => {
      expect(taxInvoice({ kind, fields: swapped })).toMatchObject({
        status: "needs_review",
        vat: null,
        total: 90000,
        doubts: [{ field: "vat", why: "negative" }],
      });
    },
  );

  test("does not hide a wrong total", () => {
    expect(taxInvoice({ fields: { ...swapped, total: "700.00" } }).doubts).toEqual([
      { field: "total", why: "sum_mismatch" },
      { field: "vat", why: "negative" },
    ]);
  });

  test("is not the same as no VAT to pay", () => {
    const fields = { subtotal: "900.00", vat: "0.00", total: "900.00" };
    expect(taxInvoice({ fields })).toMatchObject({ status: "saved", vat: 0 });
  });
});

test("foreign money is asked for in baht", () => {
  expect(taxInvoice({ currency: "usd" })).toMatchObject({
    status: "incomplete",
    currency: "USD",
    originalTotalText: "1,284.00",
    subtotal: null,
    vat: null,
    total: null,
    doubts: [{ field: "currency", why: "foreign_currency" }],
  });
});

test.each(["THB", "thb", "บาท", "฿", ""])("currency %j is baht", (currency) => {
  expect(taxInvoice({ currency })).toMatchObject({ status: "saved", currency: "THB" });
});

describe("date", () => {
  test.each<[string, FieldChange, string, string]>([
    ["absent", null, "2026-12-24", "missing"],
    ["unreadable", "24/1?/2569", "2026-12-24", "missing"],
    ["unclear", ["23/12/2569", "unclear"], "2026-12-23", "unclear"],
    ["in Thai digits, which the AI misreads without noticing", "๒๓/๑๒/๖๙", "2026-12-23", "unclear"],
    ["tomorrow", "25/12/2569", "2026-12-25", "future_date"],
    ["tomorrow in Thai digits", "๒๕/๑๒/๖๙", "2026-12-25", "future_date"],
    ["more than a year ago", "23/12/2568", "2025-12-23", "old_date"],
  ])("%s is flagged", (_name, docDate, stored, why) => {
    expect(taxInvoice({ fields: { docDate } })).toMatchObject({
      status: "needs_review",
      docDate: stored,
      doubts: [{ field: "docDate", why }],
    });
  });

  test("exactly one year ago is fine", () => {
    expect(taxInvoice({ fields: { docDate: "24/12/2568" } }).status).toBe("saved");
  });
});

describe("fields a tax invoice needs", () => {
  test.each<[FieldName, FieldChange, string, unknown]>([
    ["vendorTaxId", "0107542000012", "bad_tax_id", "0107542000012"],
    ["vendorTaxId", "010754200001", "bad_tax_id", null],
    ["vendorTaxId", null, "missing", null],
    ["vendorTaxId", ["0107542000011", "unclear"], "unclear", "0107542000011"],
    ["docNumber", ["INV-001", "unclear"], "unclear", "INV-001"],
    ["docNumber", null, "missing", null],
    ["vat", ["84.00", "unclear"], "unclear", 8400],
    ["vat", null, "missing", null],
  ])("%s %j is flagged as %s", (field, change, why, stored) => {
    const checked = taxInvoice({ fields: { [field]: change } });
    expect(checked.status).toBe("needs_review");
    expect(checked.doubts).toContainEqual({ field, why });
    expect(checked[field as "vat"]).toBe(stored);
  });

  test("the buyer's own tax ID is not the seller's", () => {
    const fields = { vendorTaxId: "0-1055-61000-00-3" };
    expect(taxInvoice({ fields })).toMatchObject({
      status: "needs_review",
      vendorTaxId: null,
      doubts: [{ field: "vendorTaxId", why: "own_tax_id" }],
    });
    expect(taxInvoice({ kind: "receipt", fields })).toMatchObject({
      status: "saved",
      vendorTaxId: null,
    });
  });

  test("are left blank without a warning on other documents", () => {
    const checked = taxInvoice({
      kind: "cash_bill",
      fields: {
        vendorName: ["ร้าน?", "unclear"],
        docNumber: ["?1", "unclear"],
        vendorTaxId: "0107542000012",
        subtotal: null,
        vat: null,
      },
    });
    expect(checked).toMatchObject({
      status: "saved",
      vendorName: null,
      docNumber: null,
      vendorTaxId: null,
      hasTaxInvoice: false,
      doubts: [],
    });
  });
});

test.each([
  ["ร้าน ร้านป้าแจ๋ว", "ร้านป้าแจ๋ว"],
  ["ร้านป้าแจ๋ว", "ร้านป้าแจ๋ว"],
  ["ร้าน ป้าแจ๋ว", "ร้าน ป้าแจ๋ว"],
])("the form's own ร้าน is dropped when the name has one: %s", (vendorName, stored) => {
  expect(taxInvoice({ fields: { vendorName } }).vendorName).toBe(stored);
});

test("a tax ID is stored without dashes", () => {
  expect(taxInvoice({ fields: { vendorTaxId: "0-1075-42000-01-1" } }).vendorTaxId).toBe(
    "0107542000011",
  );
});

describe("money in or out", () => {
  test("a slip paid to the owner is income from the sender", () => {
    expect(slip({ category: "ขายสินค้า", fields: { payeeName: "นาย สมชาย ใ***" } })).toMatchObject({
      status: "saved",
      direction: "income",
      vendorName: "นาย มานะ ข***",
      category: "ขายสินค้า",
      slipRef: "REF123",
      doubts: [],
    });
  });

  test("a slip paid by the business is an expense to the receiver, not to the bank", () => {
    expect(slip({ fields: { payerName: "บจก. กาแฟดี" } })).toMatchObject({
      status: "saved",
      direction: "expense",
      vendorName: "ร้านข้าวแกง",
      doubts: [],
    });
  });

  test("a name the bank hides part of is kept even when the AI calls it unclear", () => {
    const fields: Change["fields"] = {
      payerName: "บจก. กาแฟดี",
      payeeName: ["น.ส. ชูใจ ร***", "unclear"],
    };
    expect(slip({ fields }).vendorName).toBe("น.ส. ชูใจ ร***");
    expect(slip({ fields: { ...fields, payeeName: ["น.ส. ชูใจ ร?", "unclear"] } }).vendorName).toBe(
      null,
    );
  });

  test.each<[string, Change["fields"]]>([
    ["neither side is the owner", {}],
    ["both sides are the owner", { payerName: "บจก. กาแฟดี", payeeName: "นาย สมชาย ใ***" }],
    ["no names are shown", { payerName: null, payeeName: null }],
  ])("a slip is flagged when %s", (_name, fields) => {
    expect(slip({ fields })).toMatchObject({
      status: "needs_review",
      direction: "expense",
      doubts: [{ field: "direction", why: "unsure_direction" }],
    });
  });

  test.each<[string, Change["fields"]]>([
    ["a company whose name only starts the same", { payerName: "MR. MANA K***", payeeName: "บจก. กาแฟดี เทรดดิ้ง" }],
    ["a shop with the owner's first name", { payerName: null, payeeName: "ร้านสมชาย" }],
  ])("a slip to %s is not counted as income", (_name, fields) => {
    expect(slip({ fields })).toMatchObject({
      status: "needs_review",
      direction: "expense",
      doubts: [{ field: "direction", why: "unsure_direction" }],
    });
  });

  test.each<[string, Change["fields"]]>([
    ["the money goes to the owner", { payerName: null, payeeName: "นาย สมชาย ใ***" }],
    ["it names a sender and a receiver", {}],
  ])("a slip that the AI takes for a receipt is flagged when %s", (_name, fields) => {
    expect(slip({ kind: "receipt", fields })).toMatchObject({
      status: "needs_review",
      doubts: [{ field: "direction", why: "unsure_direction" }],
    });
  });

  test("a receipt from the owner's own shop is flagged", () => {
    expect(taxInvoice({ fields: { vendorName: "บจก. กาแฟดี" } })).toMatchObject({
      status: "needs_review",
      direction: "expense",
      doubts: [{ field: "direction", why: "unsure_direction" }],
    });
  });
});

describe("category", () => {
  test.each([
    ["ค่าเดินทาง", "ค่าเดินทาง"],
    [" ค่าเดินทาง ", "ค่าเดินทาง"],
    ["เสื้อผ้า", "อื่นๆ"],
    ["ขายสินค้า", "อื่นๆ"], // belongs to income, but this is an expense
  ])("%j becomes %j", (category, stored) => {
    expect(taxInvoice({ category }).category).toBe(stored);
  });
});

test("several problems are all reported", () => {
  const checked = taxInvoice({ fields: { total: "1,384.00", docDate: null, docNumber: null } });
  expect(checked.doubts).toEqual([
    { field: "total", why: "sum_mismatch" },
    { field: "docDate", why: "missing" },
    { field: "docNumber", why: "missing" },
  ]);
});
