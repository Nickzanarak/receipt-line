import { expect, test } from "vitest";
import type { transactions } from "@/db/schema";
import { withScope } from "@/db/scope";
import { entriesBetween } from "@/entries/entry";
import { monthTotals } from "@/entries/month";
import { entriesWorkbook } from "@/export/entries-workbook";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";
import { type ReadSheet, readXlsx } from "../../tests/helpers/xlsx";

const db = await createTestDb();
const linkTo = ({ id }: { id: string }) => `https://web.example/app/entries/${id}?a=1&b=2`;
const HEADINGS = [
  "วันที่", "ประเภท", "ผู้ขาย/ผู้จ่าย", "เลขผู้เสียภาษี", "เลขที่เอกสาร", "มีใบกำกับภาษี", "รายละเอียด", "หมวด",
  "ก่อนภาษี", "ส่วนลด", "VAT", "หัก ณ ที่จ่าย", "ยอดชำระ", "สถานะ", "ลิงก์เปิดบิล",
];
const VENDOR = 2;
const TOTAL = 12;
const STATUS = 13;

type Change = Partial<typeof transactions.$inferInsert>;
async function shopWith(...entries: Change[]) {
  const shop = await addBusiness(db);
  const ids: string[] = [];
  for (const entry of entries) {
    const categoryId = entry.direction === "income" ? shop.incomeCategoryId : shop.expenseCategoryId;
    ids.push((await addTransaction(db, shop, { categoryId, ...entry })).id);
  }
  const download = async (from: string, to: string) => {
    const range = { from, to };
    const found = await withScope(db, { userId: shop.userId }, (tx) => entriesBetween(tx, shop.businessId, range, 100));
    return readXlsx(await entriesWorkbook(found, range, linkTo));
  };
  return { ...shop, ids, download };
}

/** The rows from the heading of a block up to the empty one after it. */
const block = ({ rows }: ReadSheet, title: string) => {
  const from = rows.findIndex(([first]) => first === title);
  const length = rows.slice(from).findIndex((row) => row.every((cell) => cell === null));
  return rows.slice(from + 1, length < 0 ? undefined : from + length);
};

test("has a sheet for everything and one for each month, and sums that the web shows too", async () => {
  const shop = await shopWith(
    { docDate: "2026-11-30", total: 10_05 },
    { docDate: "2026-12-01", total: 20 },
    { docDate: "2026-12-31", total: 1_284_50 },
    { docDate: "2026-12-15", total: 9_999_999_99, direction: "income" },
    { docDate: "2026-12-16", total: -50_00, direction: "income" },
    { docDate: "2026-12-10", total: 700_00, paid: false, kind: "invoice" },
    { docDate: "2026-12-11", total: 800_00, deletedAt: new Date() },
    { docDate: "2027-01-01", total: 900_00 },
  );
  const sheets = await shop.download("2026-11-01", "2026-12-31");
  expect(sheets.map(({ name }) => name)).toEqual(["รวม", "พ.ย. 2569", "ธ.ค. 2569"]);
  const [everything, ...months] = sheets;
  for (const sheet of sheets) for (const title of ["รายรับ", "รายจ่าย", "ยังไม่นับ"]) expect(block(sheet, title)[0]).toEqual(HEADINGS);

  const sum = (sheet: ReadSheet, title: string) => block(sheet, title).at(-1)![TOTAL];
  let [income, expense] = [0, 0];
  for (const [i, month] of ["2026-11", "2026-12"].entries()) {
    const totals = await withScope(db, { userId: shop.userId }, (tx) => monthTotals(tx, shop.businessId, month));
    expect([sum(months[i], "รายรับ"), sum(months[i], "รายจ่าย")]).toEqual([totals.income / 100, totals.expense / 100]);
    income += totals.income;
    expense += totals.expense;
  }
  expect([sum(everything, "รายรับ"), sum(everything, "รายจ่าย")]).toEqual([income / 100, expense / 100]);
  expect(everything.rows.slice(0, 5)).toEqual([
    ["รายรับรายจ่าย 1 พ.ย. 2569 ถึง 31 ธ.ค. 2569"],
    ["เงินเข้า", null, income / 100],
    ["เงินออก", null, expense / 100],
    ["คงเหลือ", null, (income - expense) / 100],
    expect.anything(),
  ]);
  // The oldest first, and what is not paid by itself.
  expect(block(everything, "รายจ่าย").slice(1, -1).map((row) => row[TOTAL])).toEqual([10.05, 0.2, 1284.5]);
  expect(block(everything, "ยังไม่นับ").slice(1).map((row) => [row[TOTAL], row[STATUS]])).toEqual([[700, "ยังไม่จ่าย"]]);
});

test("a bill has all its fields, a real date and a link", async () => {
  const shop = await shopWith({
    docDate: "2026-12-24", kind: "tax_invoice", vendorName: "บริษัท เมฆขาว จำกัด", vendorTaxId: "0105561234560", docNumber: "0012",
    hasTaxInvoice: true, description: "กล่อง & ถุง <ใหญ่>", subtotal: 1000_00, discount: 10_00, vat: 69_30, wht: 29_70, total: 1029_60,
    status: "needs_review", doubts: [{ field: "docNumber", why: "unclear" }],
  });
  const [, december] = await shop.download("2026-12-01", "2026-12-31");
  const day = (Date.parse("2026-12-24") - Date.parse("1899-12-30")) / 86_400_000;
  expect(block(december, "รายจ่าย")[1]).toEqual([
    day, "รายจ่าย (ใบกำกับภาษี)", "บริษัท เมฆขาว จำกัด", "0105561234560", "0012", "มี", "กล่อง & ถุง <ใหญ่>", "อื่นๆ",
    1000, 10, 69.3, 29.7, 1029.6, "ต้องตรวจ", "เปิดดู",
  ]);
  expect(Object.values(december.links)).toEqual([linkTo({ id: shop.ids[0] })]);
  const row = december.rows.findIndex((cells) => cells[3] === "0105561234560") + 1;
  expect(Object.keys(december.links)).toEqual([`O${row}`]);
});

test("nothing that a shop is called becomes a formula", async () => {
  const names = ['=HYPERLINK("http://bad.example","x")', "+66", "-5", "@x", "=1+1", "a\u0008b"];
  const shop = await shopWith(...names.map((vendorName) => ({ vendorName })));
  const [everything] = await shop.download("2026-12-01", "2026-12-31");
  const written = block(everything, "รายจ่าย").slice(1, -1).map((row) => row[VENDOR]);
  expect(written.slice(0, 5).sort()).toEqual(names.slice(0, 5).sort());
  expect(everything.xml).not.toMatch(/<f[ >]/);
});

test("what has no amount or is not paid is not in the sums", async () => {
  const shop = await shopWith(
    { total: null, status: "incomplete" },
    { total: null, status: "incomplete", currency: "USD", originalTotalText: "24.00" },
    { total: null, status: "incomplete", paid: false, direction: "income" },
  );
  const [everything] = await shop.download("2026-12-01", "2026-12-31");
  expect(block(everything, "ยังไม่นับ").slice(1).map((row) => row[STATUS]).sort()).toEqual([
    "ยังไม่ได้รับเงิน, ไม่มียอด", "ไม่มียอด", "ไม่มียอด (24.00 USD)",
  ].sort());
  expect(block(everything, "รายจ่าย").at(-1)![TOTAL]).toBe(0);
});

test("nothing at all still gives a file with headings", async () => {
  const sheets = await (await shopWith()).download("2026-12-01", "2026-12-31");
  expect(sheets.map(({ name }) => name)).toEqual(["รวม"]);
  expect(block(sheets[0], "รายรับ")[0]).toEqual(HEADINGS);
});
