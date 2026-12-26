import type { Direction } from "@/bill/check-bill";
import { parseBaht, type Satang } from "@/lib/money";
import { toArabicDigits } from "@/lib/thai-digits";

/** One card each, and LINE takes five messages in one answer. */
export const MOST_NOTES = 5;
const MOST_LETTERS = 100;

export interface Note {
  description: string;
  total: Satang;
  direction: Direction;
  /** 0 is today. */
  daysAgo: number;
}

export type ParsedNote =
  | { kind: "items"; items: Note[] }
  | { kind: "only_amount"; total: Satang }
  | { kind: "only_name"; name: string }
  /** Has numbers, but not in a form that is certain. */
  | { kind: "unclear" }
  | { kind: "too_many" }
  /** Nothing to note down. */
  | { kind: "other" };

const INCOME_WORDS = ["ขาย", "รับ", "รายรับ", "รายได้", "เงินเข้า"];
const DAYS_AGO: Record<string, number> = { วันนี้: 0, เมื่อวาน: 1, เมื่อวานนี้: 1, วานนี้: 1, เมื่อวานซืน: 2 };
const SMALL_TALK =
  /^(?:สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|hello|hi\b|ขอบคุณ|ขอบใจ|thank|โอเค|ok\b|ครับ|ค่ะ|คับ|จ้า|ทดสอบ|test)/i;
const QUESTION = /[?？]|ไหม|มั้ย|ยังไง|อย่างไร|ทำไม|เท่าไ|อะไร|หรือเปล่า|หรือป่าว/;
/** A date or a time can be taken for an amount, and changes what the entry means. */
const DATE_OR_TIME = /\d\s*[/:]\s*\d|วันที่/;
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
  const parsed = parts.map(parsePart);
  if (parsed.length === 1) return parsed[0];

  const items = parsed.flatMap((part) => (part.kind === "items" ? part.items : []));
  if (items.length < parsed.length) {
    return { kind: parsed.some((part) => "total" in part || part.kind === "items" || part.kind === "unclear") ? "unclear" : "other" };
  }
  return items.length > MOST_NOTES ? { kind: "too_many" } : { kind: "items", items };
}

function parsePart(part: string): ParsedNote {
  if (!/\d/.test(part)) return parseWords(part);
  if (DATE_OR_TIME.test(part)) return { kind: "unclear" };

  const { words, daysAgo } = takeDay(part.split(" "));
  const last = amountOf(words.at(-1) ?? "");
  const numbers = words.filter((word) => amountOf(word) !== null);

  let total: Satang;
  let name: string[];
  if (last !== null) {
    [total, name] = [last, words.slice(0, -1)];
  } else if (numbers.length === 1 && numbers[0] === words[0] && !/\d/.test(words.slice(1).join(""))) {
    [total, name] = [amountOf(words[0])!, words.slice(1)];
  } else {
    // "กาแฟ65". Not after a Latin letter: "A4" is a size of paper.
    const glued = /^(.*[ก-๙])(\d[\d,]*(?:\.\d{1,2})?)$/.exec(words.at(-1) ?? "");
    const amount = glued && amountOf(glued[2]);
    if (!glued || amount === null) return { kind: "unclear" };
    [total, name] = [amount, [...words.slice(0, -1), glued[1]]];
  }

  if (name.length === 0) return total > 0 ? { kind: "only_amount", total } : { kind: "other" };
  const { direction, rest } = takeDirection(name);
  if (!direction) return { kind: "unclear" };
  const description = rest.join(" ");
  if (total <= 0) return { kind: "only_name", name: description };
  if (description.length > MOST_LETTERS || !/\p{L}/u.test(description)) return { kind: "unclear" };
  return { kind: "items", items: [{ description, total, direction, daysAgo }] };
}

function parseWords(part: string): ParsedNote {
  const isName = /\p{L}/u.test(part) && part.length <= 40 && !SMALL_TALK.test(part) && !QUESTION.test(part);
  return isName ? { kind: "only_name", name: part } : { kind: "other" };
}

/** Longer numbers, and those with a leading 0, are those of phones and accounts. */
function amountOf(word: string): Satang | null {
  if (/^0\d/.test(word) || /^[-+]?[\d,]{11,}/.test(word)) return null;
  const amount = parseBaht(word);
  return amount !== null && Math.abs(amount) < 100_000_000_00 ? amount : null;
}

function takeDay(words: string[]): { words: string[]; daysAgo: number } {
  for (const [word, rest] of [
    [words[0], words.slice(1)],
    [words.at(-1)!, words.slice(0, -1)],
  ] as const) {
    if (Object.hasOwn(DAYS_AGO, word)) return { words: rest, daysAgo: DAYS_AGO[word] };
  }
  return { words, daysAgo: 0 };
}

/** Without a direction when the first word only begins like money coming in: "รับประทาน". */
function takeDirection(name: string[]): { direction: Direction | null; rest: string[] } {
  const [first, ...rest] = name;
  if (INCOME_WORDS.includes(first)) return { direction: "income", rest: rest.length > 0 ? rest : name };
  if (INCOME_WORDS.some((word) => first.startsWith(word))) return { direction: null, rest: name };
  return { direction: "expense", rest: name };
}
