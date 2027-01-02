import { DUE_WORDS, readDueDate } from "@/chat/parse-change";
import type { IsoDate } from "@/lib/thai-date";
import { toArabicDigits } from "@/lib/thai-digits";

// What somebody adds to a new entry about when it has to be paid. No AI: a wrong
// day would mean a reminder that never comes.

export type When =
  | { kind: "none" }
  /** "ค่าของ 2400 ครบกำหนด 15/1" */
  | { kind: "due"; date: IsoDate; rest: string }
  /** "ค่าเช่า 8000 ทุกวันที่ 5". The 31st is the end of the month. */
  | { kind: "monthly"; day: number; rest: string }
  /** It says so, but not clearly which day. */
  | { kind: "due_unclear" }
  | { kind: "monthly_unclear" };

const DUE = new RegExp(`^([\\s\\S]*\\S)\\s+(?:${DUE_WORDS})(?:\\s*วันที่)?\\s*[:=]?\\s*([\\s\\S]*)$`);
const MONTHLY =
  /(?:^|\s)(?:ทุกๆ?\s*(?:สิ้นเดือน|(?:เดือน\s*)?(?:วัน)?ที่\s*(\d{1,2})(?:\s*ของ(?:ทุก)?เดือน)?)|ทุกๆ?\s*เดือน\s+สิ้นเดือน)(?=\s|$)/;
const EVERY_MONTH = /(?:^|\s)(?:ทุกๆ?\s*(?:เดือน|สิ้นเดือน|วันที่|ที่\s*\d)|รายการประจำ)(?=\s|\d|วัน|ที่|สิ้น|$)/;

export function takeWhen(text: string, today: IsoDate): When {
  const words = toArabicDigits(text).trim();
  if (EVERY_MONTH.test(words)) {
    const match = MONTHLY.exec(words);
    const day = match ? Number(match[1] ?? 31) : 0;
    if (!match || day < 1 || day > 31) return { kind: "monthly_unclear" };
    const rest = words.replace(MONTHLY, " ").trim();
    // "ทุกวันที่ 5 และ 20" is more than we can do.
    return rest ? { kind: "monthly", day, rest } : { kind: "monthly_unclear" };
  }
  const due = DUE.exec(words);
  if (!due) return { kind: "none" };
  const date = readDueDate(due[2].trim(), today);
  return date ? { kind: "due", date, rest: due[1] } : { kind: "due_unclear" };
}
