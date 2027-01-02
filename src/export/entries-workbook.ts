import writeExcelFile, { type CellObject, type Feature, type FileContent, type Row, type Sheet } from "write-excel-file/node";
import type { DateRange, FullEntry } from "@/entries/entry";
import { counts } from "@/entries/month";
import { KIND_NAMES } from "@/entries/words";
import type { Satang } from "@/lib/money";
import { formatThaiDate, formatThaiMonth, type IsoDate } from "@/lib/thai-date";

// The sums are written as numbers. There are no formulas in the file, and what
// stands on a bill is written as text, so that nothing in it can become one.

/** Where the last column leads, or null when there is nothing to open. */
type LinkTo = (entry: FullEntry) => string | null;
type Link = { cell: string; to: string };

/** Written as text also when somebody edits it, so a tax ID keeps its first 0. */
const text = (value: string | null): CellObject | null => (value ? { value, type: String, format: "@" } : null);
const date = (value: IsoDate): CellObject => ({ value: new Date(value), type: Date, format: "dd/mm/bbbb", align: "left" });
const money = (value: Satang | null): CellObject | null =>
  value === null ? null : { value: value / 100, type: Number, format: "#,##0.00" };
const bold = (cell: CellObject | null): CellObject | null => cell && { ...cell, fontWeight: "bold" };

const COLUMNS: { title: string; width: number; cell: (entry: FullEntry, link: string | null) => CellObject | null }[] = [
  { title: "วันที่", width: 12, cell: ({ docDate }) => date(docDate) },
  {
    title: "ประเภท",
    width: 25,
    cell: ({ direction, kind }) =>
      text(`${direction === "income" ? "รายรับ" : "รายจ่าย"} (${kind ? KIND_NAMES[kind] : "พิมพ์เอง"})`),
  },
  { title: "ผู้ขาย/ผู้จ่าย", width: 30, cell: ({ vendorName }) => text(vendorName) },
  { title: "เลขผู้เสียภาษี", width: 16, cell: ({ vendorTaxId }) => text(vendorTaxId) },
  { title: "เลขที่เอกสาร", width: 18, cell: ({ docNumber }) => text(docNumber) },
  { title: "มีใบกำกับภาษี", width: 14, cell: ({ hasTaxInvoice }) => text(hasTaxInvoice ? "มี" : "ไม่มี") },
  { title: "รายละเอียด", width: 34, cell: ({ description }) => text(description) },
  { title: "หมวด", width: 24, cell: ({ category }) => text(category) },
  { title: "ก่อนภาษี", width: 14, cell: ({ subtotal }) => money(subtotal) },
  { title: "ส่วนลด", width: 12, cell: ({ discount }) => money(discount) },
  { title: "VAT", width: 12, cell: ({ vat }) => money(vat) },
  { title: "หัก ณ ที่จ่าย", width: 13, cell: ({ wht }) => money(wht) },
  { title: "ยอดชำระ", width: 15, cell: ({ total }) => money(total) },
  { title: "สถานะ", width: 24, cell: (entry) => text(statusOf(entry)) },
  {
    title: "ลิงก์เปิดบิล",
    width: 12,
    cell: (_, link) => link === null ? null : { value: "เปิดดู", type: String, textColor: "#0b6e63", textDecoration: { underline: true } },
  },
];
const LINK_COLUMN = "O";
const TOTAL_COLUMN = COLUMNS.findIndex(({ title }) => title === "ยอดชำระ");

function statusOf({ status, paid, dueDate, direction, total, currency, originalTotalText }: FullEntry): string {
  const printed = currency === "THB" ? null : [originalTotalText, currency].filter(Boolean).join(" ");
  const parts = [
    !paid && (direction === "income" ? "ยังไม่ได้รับเงิน" : "ยังไม่จ่าย"),
    !paid && dueDate && `ครบกำหนด ${formatThaiDate(dueDate)}`,
    total === null && `ไม่มียอด${printed ? ` (${printed})` : ""}`,
    status === "needs_review" && "ต้องตรวจ",
  ].filter(Boolean);
  return parts.join(", ") || "บันทึกแล้ว";
}

/** One sheet with all entries, then one for each month that has some. */
export async function entriesWorkbook(entries: FullEntry[], { from, to }: DateRange, linkTo: LinkTo): Promise<Uint8Array> {
  const sorted = entries.toSorted((a, b) => a.docDate.localeCompare(b.docDate));
  const months = Map.groupBy(sorted, ({ docDate }) => docDate.slice(0, 7));
  const sheets = [
    sheetOf("รวม", `รายรับรายจ่าย ${formatThaiDate(from)} ถึง ${formatThaiDate(to)}`, sorted, linkTo),
    ...[...months].map(([month, ofMonth]) => {
      const name = formatThaiMonth(month);
      return sheetOf(name, `รายรับรายจ่าย ${name}`, ofMonth, linkTo);
    }),
  ];
  const features = [clickable(sheets.map(({ links }) => links))];
  return writeExcelFile(sheets.map(({ sheet }) => sheet), { features }).toBuffer();
}

function sheetOf(name: string, title: string, entries: FullEntry[], linkTo: LinkTo) {
  const blocks = [
    { title: "รายรับ", sum: "รวมรายรับ", entries: entries.filter((entry) => counts(entry) && entry.direction === "income") },
    { title: "รายจ่าย", sum: "รวมรายจ่าย", entries: entries.filter((entry) => counts(entry) && entry.direction === "expense") },
    { title: "ยังไม่นับ", sum: null, entries: entries.filter((entry) => !counts(entry)) },
  ];
  const [income, expense] = blocks.map((block) => block.entries.reduce((sum, { total }) => sum + (total ?? 0), 0));
  const data: Row[] = [
    [{ value: title, type: String, fontWeight: "bold", fontSize: 14 }],
    [text("เงินเข้า"), null, money(income)],
    [text("เงินออก"), null, money(expense)],
    [bold(text("คงเหลือ")), null, bold(money(income - expense))],
  ];
  const links: Link[] = [];
  for (const block of blocks) {
    data.push([], [{ value: block.title, type: String, fontWeight: "bold", fontSize: 12 }]);
    data.push(COLUMNS.map(({ title }) => ({ value: title, type: String, fontWeight: "bold", backgroundColor: "#dff1ec" })));
    for (const entry of block.entries) {
      const to = linkTo(entry);
      data.push(COLUMNS.map(({ cell }) => cell(entry, to)));
      if (to) links.push({ cell: `${LINK_COLUMN}${data.length}`, to });
    }
    if (block.sum) {
      const sum = block.title === "รายรับ" ? income : expense;
      const row = COLUMNS.map((_, i) => (i === 0 ? text(block.sum) : i === TOTAL_COLUMN ? money(sum) : null));
      data.push(row.map(bold));
    }
  }
  const sheet: Sheet<FileContent> = {
    sheet: name,
    data,
    columns: COLUMNS.map(({ width }) => ({ width })),
    orientation: "landscape",
  };
  return { sheet, links };
}

const LINK_TYPE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink";
const escaped = (address: string) => address.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The package can only link with a formula. This writes real links, sheet by sheet. */
const clickable = (links: Link[][]): Feature<FileContent | string> => ({
  files: {
    transform: {
      "xl/worksheets/sheet{id}.xml": {
        transform: (xml, _, { sheetIndex }) => {
          if (links[sheetIndex].length === 0) return xml;
          const list = links[sheetIndex].map(({ cell }, i) => `<hyperlink ref="${cell}" r:id="rId-bill-${i + 1}"/>`);
          // Excel calls the file broken when they are in another place.
          return xml.replace(/<pageMargins|<pageSetup|<drawing|<\/worksheet>/, (next) => `<hyperlinks>${list.join("")}</hyperlinks>${next}`);
        },
      },
      "xl/worksheets/_rels/sheet{id}.xml.rels": {
        insert: (_, { sheetIndex }) =>
          links[sheetIndex]
            .map(({ to }, i) => `<Relationship Id="rId-bill-${i + 1}" Type="${LINK_TYPE}" Target="${escaped(to)}" TargetMode="External"/>`)
            .join(""),
      },
    },
  },
});
