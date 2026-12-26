import type { Change } from "@/entries/apply-change";
import { parseTypedBaht } from "@/lib/money";
import { addDays, type IsoDate, parseThaiDate } from "@/lib/thai-date";
import { toArabicDigits } from "@/lib/thai-digits";

const MOST_LETTERS = 200;

export type ParsedChange =
  | { kind: "change"; change: Change }
  | { kind: "delete" }
  | { kind: "confirm" }
  /** At least one line is not certain. Then nothing at all is changed. */
  | { kind: "unknown" };

type Read = (value: string, today: IsoDate) => Change | null;
/** Another part of the entry on the same line. Then we do not know where the first one ends. */
const NEXT_FIELD = /\s(?:ยอด\S*|ราคา|วันที่|ร้าน|ชื่อร้าน|หมวด|หมวดหมู่|เลขที่\S*|รายละเอียด|รายการ)[\s:=]+\S/;
const FROM_TO = /^(?:จาก\s*)?[\d,.]+\s*(?:บาท\s*)?เป็น\s*(?=\d)/;
const text =
  (field: "vendorName" | "description" | "category" | "docNumber"): Read =>
  (value) => (NEXT_FIELD.test(value) ? null : { [field]: value.slice(0, MOST_LETTERS) });
const total: Read = (value) => {
  const amount = parseTypedBaht(value.replace(FROM_TO, ""));
  return amount !== null && amount > 0 ? { total: amount } : null;
};
const docDate: Read = (value, today) => {
  const date = readDate(value, today);
  return date ? { docDate: date } : null;
};

/** What people call the parts of an entry. */
const FIELDS: [names: string, read: Read][] = [
  ["ยอดจริง|ยอดเงิน|ยอดรวม|ยอด|ราคา|จำนวนเงิน", total],
  ["วันที่|วัน", docDate],
  ["ชื่อร้าน|ร้าน|ผู้ขาย|จาก", text("vendorName")],
  ["รายละเอียด|รายการ|ชื่อรายการ", text("description")],
  ["หมวดหมู่|หมวด", text("category")],
  ["เลขที่เอกสาร|เลขที่ใบกำกับภาษี|เลขที่ใบกำกับ|เลขที่บิล|เลขที่ใบเสร็จ|เลขที่", text("docNumber")],
];
const PATTERNS = FIELDS.map(
  ([names, read]) => [new RegExp(`^(?:${names})(?:เป็น)?(?:\\s*[:=]\\s*|\\s+|(?=\\d|จาก\\s*\\d))(.+)$`), read] as const,
);
const WHOLE_LINES: [RegExp, Change][] = [
  [/^(?:จ่ายแล้ว|จ่ายเงินแล้ว|ได้เงินแล้ว|รับเงินแล้ว)$/, { paid: true }],
  [/^(?:ยังไม่ได้จ่าย|ยังไม่จ่าย|ค้างจ่าย|ยังไม่ได้เงิน|ยังไม่ได้รับเงิน)$/, { paid: false }],
  [/^(?:เป็น)?(?:รายรับ|เงินเข้า)$/, { direction: "income" }],
  [/^(?:เป็น)?(?:รายจ่าย|เงินออก)$/, { direction: "expense" }],
];

/** Reads what somebody wants to correct, one thing per line. No AI: a wrong guess would change money. */
export function parseChange(message: string, today: IsoDate): ParsedChange {
  const lines = toArabicDigits(message)
    .split("\n")
    .map((line) => line.trim().replace(/\s+/g, " ").replace(/^แก้(?:ไข)?\s*(?!ว(?!ัน))/, ""))
    .filter(Boolean);
  if (lines.length === 1) {
    if (/^ลบ(?:\s*(?:รายการ|บิล|อัน)?(?:นี้)?)$/.test(lines[0])) return { kind: "delete" };
    if (/^(?:ถูกต้อง|ถูกแล้ว|ถูก|โอเค|ok)(?:แล้ว)?$/i.test(lines[0])) return { kind: "confirm" };
  }
  const changes = lines.map((line) => readLine(line, today));
  if (changes.length === 0 || changes.includes(null)) return { kind: "unknown" };
  return { kind: "change", change: Object.assign({}, ...changes) };
}

function readLine(line: string, today: IsoDate): Change | null {
  for (const [pattern, change] of WHOLE_LINES) if (pattern.test(line)) return change;
  // "จาก 500 เป็น 600" is no shop with the name "500 เป็น 600".
  if (/^จาก\s*[\d,.]+(?:\s|$)/.test(line)) return total(line, today);
  for (const [pattern, read] of PATTERNS) {
    const match = pattern.exec(line);
    if (match) return read(match[1].trim(), today);
  }
  // Only a number, in answer to a card, is the amount.
  return total(line, today);
}

/** With the year or without. Anything after it would be lost without a word. */
const ONLY_A_DATE =
  /^(?:\d{1,4}\s*[-/.]\s*\d{1,2}(?:\s*[-/.]\s*\d{1,4})?|\d{1,2}\s*(?:[ก-๙]|[a-z])[ก-๙a-z.]*\s*(?:\d{4}|\d{2})?)$/i;

/** Without a year or a month, the latest such day that is not in the future. */
function readDate(value: string, today: IsoDate): IsoDate | null {
  const daysAgo = ["วันนี้", "เมื่อวาน", "เมื่อวานซืน"].indexOf(value);
  if (daysAgo >= 0) return addDays(today, -daysAgo);
  const [year, month] = today.split("-").map(Number);

  if (/^\d{1,2}$/.test(value)) {
    // At most two months back: "31" in March was in January.
    for (let back = 0; back < 3; back++) {
      const first = new Date(Date.UTC(year, month - 1 - back, 1)).toISOString();
      const date = parseThaiDate(`${value}/${first.slice(5, 7)}/${first.slice(0, 4)}`, today);
      if (date && date <= today) return date;
    }
    return null;
  }
  if (!ONLY_A_DATE.test(value)) return null;
  const complete = parseThaiDate(value, today);
  if (complete) return complete;
  const separator = /^\d{1,2}\s*[-/.]\s*\d{1,2}$/.test(value) ? "/" : " ";
  const dayAndMonth = separator === "/" ? value.replace(/\s*[-/.]\s*/, "/") : value;
  for (const candidate of [year, year - 1]) {
    const date = parseThaiDate(`${dayAndMonth}${separator}${candidate}`, today);
    if (date && date <= today) return date;
  }
  return null;
}
