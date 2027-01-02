import type { Change } from "@/entries/apply-change";
import { OTHER } from "@/entries/categories";
import type { FullEntry } from "@/entries/entry";
import type { Typed } from "@/entries/save-typed";
import { formatBaht, parseTypedBaht, type Satang } from "@/lib/money";
import { isValidThaiTaxId, normalizeTaxId } from "@/lib/tax-id";
import { toArabicDigits } from "@/lib/thai-digits";
import { calendarDate, type IsoDate } from "@/lib/thai-date";

/** What stands in each field of the form, by its name. */
export type Values = Record<string, string>;

type Shown = Pick<FullEntry, Exclude<keyof Change, "category" | "total">> & {
  category: string;
  total: Satang | null;
};
const amountText = (amount: Satang | null) => (amount === null ? "" : formatBaht(amount));

export function formValues(entry: Shown): Values {
  const [year, month, day] = entry.docDate.split("-");
  const [dueYear, dueMonth, dueDay] = entry.dueDate?.split("-") ?? [];
  return {
    direction: entry.direction,
    total: amountText(entry.total),
    day: String(Number(day)),
    month: String(Number(month)),
    year,
    vendorName: entry.vendorName ?? "",
    category: entry.category,
    description: entry.description,
    paid: entry.paid ? "yes" : "no",
    dueDay: dueDay ? String(Number(dueDay)) : "",
    dueMonth: dueMonth ? String(Number(dueMonth)) : "",
    dueYear: dueYear ?? "",
    vendorTaxId: entry.vendorTaxId ?? "",
    branch: entry.branch ?? "",
    docNumber: entry.docNumber ?? "",
    subtotal: amountText(entry.subtotal),
    discount: amountText(entry.discount),
    vat: amountText(entry.vat),
    wht: amountText(entry.wht),
  };
}

/** The form for something new: money out, today, paid. */
export const blankValues = (today: IsoDate): Values =>
  formValues({
    direction: "expense",
    total: null,
    docDate: today,
    vendorName: null,
    category: OTHER,
    description: "",
    paid: true,
    dueDate: null,
    vendorTaxId: null,
    branch: null,
    docNumber: null,
    subtotal: null,
    discount: null,
    vat: null,
    wht: null,
  });

export type Read = { value: unknown } | { problem: string };
const ok = (value: unknown): Read => ({ value });
export const wrong = (problem: string): Read => ({ problem });

export const text =
  (most: number, whenEmpty: Read = ok(null)) =>
  ([typed]: string[]): Read => {
    const words = typed.replace(/\s+/g, " ").trim();
    if (!words) return whenEmpty;
    return words.length > most ? wrong(`ยาวเกิน ${most} ตัวอักษร`) : ok(words);
  };
export const oneOf =
  (choices: Record<string, unknown>) =>
  ([typed]: string[]): Read =>
    Object.hasOwn(choices, typed) ? ok(choices[typed]) : wrong("กรุณาเลือก");

const AMOUNT_PROBLEM = "ใส่เป็นตัวเลข เช่น 1,250.50";
const TOO_LARGE = "ใส่ได้ไม่เกิน 99,999,999.99";
/** Why this is no amount that we take. */
const amountProblem = (typed: string) =>
  /^[1-9]\d{8,}(\.\d*)?$/.test(toArabicDigits(typed).replace(/[,\s]/g, "")) ? TOO_LARGE : AMOUNT_PROBLEM;
const amount = ([typed]: string[]): Read => {
  if (!typed.trim()) return ok(null);
  const value = parseTypedBaht(typed);
  return value === null || value < 0 ? wrong(amountProblem(typed)) : ok(value);
};
export const total = ([typed]: string[]): Read => {
  const value = parseTypedBaht(typed);
  if (value === null) return wrong(typed.trim() ? amountProblem(typed) : "ใส่ยอดเงิน");
  return value > 0 ? ok(value) : wrong("ยอดเงินต้องมากกว่า 0");
};
const date = (parts: string[]): Read => {
  const [year, month, day] = parts.map(Number);
  const read = calendarDate(year, month, day);
  return read ? ok(read) : wrong("ไม่มีวันที่นี้ในปฏิทิน");
};
/** May be left open, but not half of it. */
const dateOrNone = (parts: string[]): Read => {
  if (parts.every((part) => !part)) return ok(null);
  return parts.some((part) => !part) ? wrong("เลือกวัน เดือน และปีให้ครบ") : date(parts);
};
const taxId = ([typed]: string[]): Read => {
  if (!typed.trim()) return ok(null);
  const digits = normalizeTaxId(typed);
  if (!digits) return wrong("ต้องเป็นตัวเลข 13 หลัก");
  return isValidThaiTaxId(digits) ? ok(digits) : wrong("เลขนี้ไม่ถูกต้อง กรุณาดูกับบิลอีกครั้ง");
};

/** Each part of an entry, the fields it is typed into, and how to read them. */
const FIELDS: { name: keyof Change; from: string[]; read: (typed: string[]) => Read }[] = [
  { name: "direction", from: ["direction"], read: oneOf({ expense: "expense", income: "income" }) },
  { name: "total", from: ["total"], read: total },
  { name: "docDate", from: ["year", "month", "day"], read: date },
  { name: "vendorName", from: ["vendorName"], read: text(200) },
  { name: "category", from: ["category"], read: text(200, wrong("กรุณาเลือก")) },
  { name: "description", from: ["description"], read: text(500, wrong("ใส่รายละเอียดสั้นๆ")) },
  { name: "paid", from: ["paid"], read: oneOf({ yes: true, no: false }) },
  { name: "dueDate", from: ["dueYear", "dueMonth", "dueDay"], read: dateOrNone },
  { name: "vendorTaxId", from: ["vendorTaxId"], read: taxId },
  { name: "branch", from: ["branch"], read: text(200) },
  { name: "docNumber", from: ["docNumber"], read: text(200) },
  { name: "subtotal", from: ["subtotal"], read: amount },
  { name: "discount", from: ["discount"], read: amount },
  { name: "vat", from: ["vat"], read: amount },
  { name: "wht", from: ["wht"], read: amount },
];
const differs = (from: string[], a: Values, b: Values) => from.some((field) => a[field] !== b[field]);

/**
 * What the person changed. A field that still says what the page had put there
 * is left out, so a misread number does not keep them from correcting the shop.
 */
export const readEntryForm = (values: Values, before: Values): ReadForm<Change> =>
  readFields(FIELDS, values, (from) => differs(from, values, before));

/** All that was typed for a new entry. */
export const readNewEntry = (values: Values) => readFields(FIELDS, values, () => true) as ReadForm<Typed>;

export type ReadForm<T> = { ok: true; change: T } | { ok: false; fields: Record<string, string> };

export function readFields<T = Change>(
  all: { name: string; from: string[]; read: (typed: string[]) => Read }[],
  values: Values,
  isWanted: (from: string[]) => boolean,
): ReadForm<T> {
  const change: Record<string, unknown> = {};
  const fields: Record<string, string> = {};
  for (const { name, from, read } of all) {
    if (!isWanted(from)) continue;
    const result = read(from.map((field) => values[field] ?? ""));
    if ("problem" in result) fields[name] = result.problem;
    else change[name] = result.value;
  }
  if (Object.keys(fields).length > 0) return { ok: false, fields };
  return { ok: true, change: change as T };
}

const WORDS: Values = { expense: "รายจ่าย", income: "รายรับ", yes: "จ่ายแล้ว", no: "ยังไม่จ่าย" };

/**
 * The form after somebody else has changed the entry: what this person typed
 * stays, everything else is as it is now. Says where the two disagree.
 */
export function mergeForm(values: Values, before: Values, now: Values) {
  const merged = { ...now };
  const fields: Record<string, string> = {};
  for (const { name, from } of FIELDS) {
    if (!differs(from, values, before)) continue;
    for (const field of from) merged[field] = values[field];
    if (!differs(from, now, before) || !differs(from, now, values)) continue;
    const [year, month, day] = from;
    const isDate = name === "docDate" || name === "dueDate";
    const current = isDate && now[year] ? `${now[day]}/${now[month]}/${Number(now[year]) + 543}` : now[from[0]];
    fields[name] = `ตอนนี้ในระบบเป็น ${(name === "direction" || name === "paid" ? WORDS[current] : current) || "ช่องว่าง"}`;
  }
  return { values: merged, fields };
}
