import type { Change } from "@/entries/apply-change";
import { parseBaht } from "@/lib/money";
import { type IsoDate, parseThaiDate } from "@/lib/thai-date";
import { toArabicDigits } from "@/lib/thai-digits";

const MOST_LETTERS = 200;

export type ParsedChange =
  | { kind: "change"; change: Change }
  | { kind: "delete" }
  | { kind: "confirm" }
  /** At least one line is not certain. Then nothing at all is changed. */
  | { kind: "unknown" };

type Read = (value: string, today: IsoDate) => Change | null;
const text =
  (field: "vendorName" | "description" | "category" | "docNumber"): Read =>
  (value) => ({ [field]: value.slice(0, MOST_LETTERS) });
const total: Read = (value) => {
  const amount = parseBaht(value);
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
  ([names, read]) => [new RegExp(`^(?:${names})(?:เป็น)?(?:\\s*[:=]\\s*|\\s+|(?=\\d))(.+)$`), read] as const,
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
    .map((line) => line.trim().replace(/\s+/g, " ").replace(/^แก้(?:ไข)?\s*(?!ว)/, ""))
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
  for (const [pattern, read] of PATTERNS) {
    const match = pattern.exec(line);
    if (match) return read(match[1].trim(), today);
  }
  // Only a number, in answer to a card, is the amount.
  return total(line, today);
}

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

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
