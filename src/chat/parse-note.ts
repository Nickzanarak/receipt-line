import type { Direction } from "@/bill/check-bill";
import { IN_WORDS, parseTypedBaht, type Satang } from "@/lib/money";
import { toArabicDigits } from "@/lib/thai-digits";
import { NOT_PAID_YET } from "@/lib/unpaid";

/** One card each, and LINE takes five messages in one answer. */
export const MOST_NOTES = 5;
const MOST_LETTERS = 100;

export interface Note {
  description: string;
  total: Satang;
  direction: Direction;
  paid: boolean;
  /** 0 is today. */
  daysAgo: number;
}

export type ParsedNote =
  | { kind: "items"; items: Note[] }
  | { kind: "only_amount"; total: Satang }
  | { kind: "only_name"; name: string }
  /** Has numbers, but not in a form that is certain. */
  | { kind: "unclear" }
  /** "5 พัน": the amount is not in digits. */
  | { kind: "in_words" }
  /** "50 x 3": we would have to calculate. */
  | { kind: "price_each" }
  | { kind: "too_many" }
  /** Nothing to note down. */
  | { kind: "other" };

const INCOME_WORDS = ["ขาย", "ยอดขาย", "รับ", "รายรับ", "รายได้", "เงินเข้า"];
const DAYS_AGO: Record<string, number> = { วันนี้: 0, เมื่อวาน: 1, เมื่อวานนี้: 1, วานนี้: 1, เมื่อวานซืน: 2 };
const DAY_INSIDE = new RegExp(Object.keys(DAYS_AGO).join("|"));
const SMALL_TALK =
  /^(?:สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|hello|hi\b|ขอบคุณ|ขอบใจ|thank|โอเค|ok\b|ครับ|ค่ะ|คับ|จ้า|ทดสอบ|test)/i;
const QUESTION = /[?？]|ไหม|มั้ย|ยังไง|อย่างไร|ทำไม|เท่าไ|อะไร|หรือเปล่า|หรือป่าว/;
/** Can be taken for an amount, and changes what the entry means. */
const DATE_OR_TIME = new RegExp(
  [
    "\\d\\s*[/:]\\s*\\d",
    "วันที่",
    "วัน(?:จันทร์|อังคาร|พุธ|พฤหัส|ศุกร์|เสาร์|อาทิตย์)",
    "พรุ่งนี้|มะรืน",
    "(?:ม\\.ค|ก\\.พ|มี\\.ค|เม\\.ย|พ\\.ค|มิ\\.ย|ก\\.ค|ส\\.ค|ก\\.ย|ต\\.ค|พ\\.ย|ธ\\.ค)",
    "มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม",
  ].join("|"),
);
/** Money that may have come in. Only the words of INCOME_WORDS make that certain. */
const MAY_BE_INCOME =
  /ขาย|ลูกค้า|มัดจำ|รายได้|รายรับ|ได้เงิน|ได้รับ|รับเงิน|รับโอน|เงินเข้า|เงินคืน|คืนเงิน|คืนของ|ยืม|กู้|โอน(?:เงิน)?(?:มา|เข้า)|กำไร|ดอกเบี้ย/;
/** The amount would have to be calculated: "50 x 3", "จำนวน 3", "ถุงละ 150". */
const PRICE_EACH = /\d\s*[x×*]\s*\d|จำนวน\s*\d|ละ\s*\d/i;
const COUNTED = new RegExp(
  "^(?:แก้ว|ชิ้น|ถุง|ขวด|กก\\.?|กรัม|โล|กิโล|กล่อง|จาน|ชาม|ถ้วย|อัน|ใบ|แผ่น|แผง|ตัว|คน|ครั้ง|วัน|คืน|ลิตร|ลูก|ห่อ|แพ็?ค|โหล|ซอง" +
    "|กระป๋อง|เส้น|ม้วน|ชุด|คู่|เครื่อง|คัน|เล่ม|ด้าม|แท่ง|เมตร|ต้น|กระสอบ|ลัง|หัว|ฟอง|เม็ด|หลอด|ไม้|มื้อ|หน่วย|ก้อน|ช่อ|ดอก|ml|มล\\.?|kg|g)$",
  "i",
);
/** What the number after it counts or names is no money. */
const BEFORE_OTHER_NUMBERS =
  /(?:^[-=]|(?<!เงิน|ราย)เดือน|เดือนที่|(?<!ราย)ปี|ชั้น|เลขที่|ไมล์|ทอน|ครั้งที่|งวดที่|ซอย|หมู่)$|^(?:ห้อง|โต๊ะ|เบอร์|รหัส|คิว)$/;
const UNIT = /(\d(?:[.,]?[-=])?)\s*(?:บาท(?:ถ้วน)?|฿|baht\b|thb\b)/gi;

/**
 * Reads what somebody typed to note down money, such as "กาแฟ 65". Rules only:
 * it is free, always the same, and never makes up an amount.
 */
export function parseNote(text: string): ParsedNote {
  const parts = toArabicDigits(text)
    .replace(UNIT, "$1 ")
    .replace(/฿\s*(?=\d)/g, "")
    .split(/[+\n]/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  if (parts.length === 0) return { kind: "other" };
  if (parts.some((part) => IN_WORDS.test(part))) return { kind: "in_words" };
  if (parts.some((part) => PRICE_EACH.test(part) && !part.includes("รวม"))) return { kind: "price_each" };
  const parsed = parts.map(parsePart);
  if (parsed.length === 1) return parsed[0];

  const items = parsed.flatMap((part) => (part.kind === "items" ? part.items : []));
  if (items.length < parsed.length) {
    return { kind: parsed.some((part) => "total" in part || part.kind === "items" || part.kind === "unclear") ? "unclear" : "other" };
  }
  // "ขาย เค้ก 90 + ชา 40": was the tea sold as well, or bought?
  const firstIncome = items.findIndex(({ direction }) => direction === "income");
  if (firstIncome >= 0 && items.slice(firstIncome).some(({ direction }) => direction === "expense")) {
    return { kind: "unclear" };
  }
  return items.length > MOST_NOTES ? { kind: "too_many" } : { kind: "items", items };
}

function parsePart(text: string): ParsedNote {
  if (!/\d/.test(text)) return parseWords(text);
  const paid = !NOT_PAID_YET.test(text);
  const part = text.replace(NOT_PAID_YET, " ").trim().replace(/\s+/g, " ");
  if (DATE_OR_TIME.test(part)) return { kind: "unclear" };

  const { words, daysAgo } = takeDay(part.split(" "));
  const last = words.at(-1) ?? "";
  let total = parseTypedBaht(last);
  let name = words.slice(0, -1);
  if (total === null && words.length > 1) {
    // "65 กาแฟ", but not "2 แก้ว".
    total = parseTypedBaht(words[0]);
    name = words.slice(1);
    if (COUNTED.test(name[0]) || /\d/.test(name.join(""))) return { kind: "unclear" };
  } else if (total === null) {
    // "กาแฟ65". Not after a Latin letter: "A4" is a size of paper.
    const glued = /^(.*[ก-๙])(\d[\d,]*(?:\.\d{1,2})?)$/.exec(last);
    total = glued && parseTypedBaht(glued[2]);
    name = glued ? [glued[1]] : [];
  }
  if (total === null || !isPrice(name)) return { kind: "unclear" };

  if (name.length === 0) return total > 0 ? { kind: "only_amount", total } : { kind: "other" };
  const { direction, rest } = takeDirection(name);
  if (!direction) return { kind: "unclear" };
  const description = rest.join(" ");
  if (total <= 0) return { kind: "only_name", name: description };
  if (description.length > MOST_LETTERS || !/\p{L}/u.test(description)) return { kind: "unclear" };
  return { kind: "items", items: [{ description, total, direction, paid, daysAgo }] };
}

function parseWords(part: string): ParsedNote {
  const isName = /\p{L}/u.test(part) && part.length <= 40 && !SMALL_TALK.test(part) && !QUESTION.test(part);
  return isName ? { kind: "only_name", name: part } : { kind: "other" };
}

/** Whether the number after these words is the price, and the only one that can be. */
function isPrice(name: string[]): boolean {
  const before = name.at(-1);
  if (before && BEFORE_OTHER_NUMBERS.test(before) && (name.length > 1 || !/^(?:ห้อง|โต๊ะ|เบอร์|รหัส|คิว)$/.test(before))) {
    return false;
  }
  return name.every((word, i) => {
    // "A4", "E20" and "M150" are names.
    if (!/\d/.test(word) || /[a-z]/i.test(word)) return true;
    const [, number, unit] = /^([\d.,]+)(.*)$/.exec(word) ?? [];
    if (!number) return false;
    const isFuel = /^(?:91|95|20|85)$/.test(word) && /น้ำมัน|โซฮอล|เบนซิน|ดีเซล/.test(name[i - 1] ?? "");
    return isFuel || COUNTED.test(unit || (name[i + 1] ?? ""));
  });
}

/** One word for the day, wherever it stands. Inside another word it is not certain. */
function takeDay(words: string[]): { words: string[]; daysAgo: number } {
  const at = words.findIndex((word) => Object.hasOwn(DAYS_AGO, word));
  if (at < 0) return { words, daysAgo: 0 };
  return { words: words.toSpliced(at, 1), daysAgo: DAYS_AGO[words[at]] };
}

/** Without a direction when only somebody who understands more can tell: "ลูกค้าโอน", "รับประทาน". */
function takeDirection(name: string[]): { direction: Direction | null; rest: string[] } {
  const [first, ...rest] = name;
  if (INCOME_WORDS.includes(first)) return { direction: "income", rest: rest.length > 0 ? rest : name };
  const all = name.join(" ");
  if (INCOME_WORDS.some((word) => first.startsWith(word)) || MAY_BE_INCOME.test(all) || DAY_INSIDE.test(all)) {
    return { direction: null, rest: name };
  }
  return { direction: "expense", rest: name };
}
