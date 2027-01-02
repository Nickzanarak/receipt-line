import { toArabicDigits } from "@/lib/thai-digits";

/** Calendar date in the Common Era, "YYYY-MM-DD". */
export type IsoDate = string;

const BUDDHIST_ERA_OFFSET = 543;
const BANGKOK_UTC_OFFSET_MS = 7 * 60 * 60 * 1000; // no daylight saving time

// Dots are removed before the lookup, so "ธ.ค." is stored as "ธค".
const MONTHS = [
  ["มค", "มกราคม", "jan", "january"],
  ["กพ", "กุมภาพันธ์", "feb", "february"],
  ["มีค", "มีนาคม", "mar", "march"],
  ["เมย", "เมษายน", "apr", "april"],
  ["พค", "พฤษภาคม", "may"],
  ["มิย", "มิถุนายน", "jun", "june"],
  ["กค", "กรกฎาคม", "jul", "july"],
  ["สค", "สิงหาคม", "aug", "august"],
  ["กย", "กันยายน", "sep", "sept", "september"],
  ["ตค", "ตุลาคม", "oct", "october"],
  ["พย", "พฤศจิกายน", "nov", "november"],
  ["ธค", "ธันวาคม", "dec", "december"],
];

const YEAR_FIRST = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?=$|[\sT,])/;
const DAY_FIRST = /^(\d{1,2})\s*([-/.])\s*(\d{1,2})\s*\2\s*(\d{4}|\d{2})(?=$|[\s,])/;
const NAMED_MONTH = /^(\d{1,2})[\s/-]*([ก-๙.]+|[a-z.]+)[\s/,-]*(\d{4}|\d{2})(?=$|[\s,])/i;
const ENGLISH_MONTH_FIRST = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?[\s,]+(\d{4})(?=$|[\s,])/i;
/** A label, a weekday or the time, in any order: "วันพฤหัสบดีที่", "Date:", "14:05 น." */
const BEFORE_DATE =
  /^(?:(?:วัน[ก-๙]*|date|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|\d{1,2}:\d{2}(?::\d{2})?(?:\s*น\.)?)[\s:.,]*)+/i;

/**
 * Reads a date as printed on a Thai bill, ignoring any label, weekday or time.
 * Numeric dates are day first. Returns null rather than guessing.
 */
export function parseThaiDate(text: string, today: IsoDate): IsoDate | null {
  const cleaned = toArabicDigits(text)
    .trim()
    .replace(BEFORE_DATE, "")
    .replace(/[พค]\.?ศ\.?/, " ")
    .replace("เดือน", " ")
    .trim();

  let match = YEAR_FIRST.exec(cleaned);
  if (match) return toIsoDate(match[1], Number(match[3]), Number(match[4]), today);

  match = DAY_FIRST.exec(cleaned);
  if (match) return toIsoDate(match[4], Number(match[3]), Number(match[1]), today);

  match = NAMED_MONTH.exec(cleaned);
  if (match) return toIsoDate(match[3], monthNumber(match[2]), Number(match[1]), today);

  match = ENGLISH_MONTH_FIRST.exec(cleaned);
  if (match) return toIsoDate(match[3], monthNumber(match[1]), Number(match[2]), today);

  return null;
}

export function todayInBangkok(now: Date = new Date()): IsoDate {
  return new Date(now.getTime() + BANGKOK_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** Midnight in Thailand, when this day begins. */
export const startOfDay = (date: IsoDate): Date => new Date(Date.parse(date) - BANGKOK_UTC_OFFSET_MS);

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** This day of a month, "2026-02", or its last one when it is shorter. */
export function dayOfMonth(yearAndMonth: string, day: number): IsoDate {
  const last = Number(addDays(`${addMonths(yearAndMonth, 1)}-01`, -1).slice(8));
  return `${yearAndMonth}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** The first such day of a month from today on. */
export function nextDay(day: number, today: IsoDate): IsoDate {
  const month = today.slice(0, 7);
  const here = dayOfMonth(month, day);
  return here >= today ? here : dayOfMonth(addMonths(month, 1), day);
}

/** Whole days from one day to another, negative when that was before. */
export const daysBetween = (from: IsoDate, to: IsoDate): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** 1-12, or 0 when the name is unknown. */
function monthNumber(name: string): number {
  const key = name.replaceAll(".", "").toLowerCase();
  return MONTHS.findIndex((names) => names.includes(key)) + 1;
}

function toIsoDate(yearText: string, month: number, day: number, today: IsoDate): IsoDate | null {
  const year =
    yearText.length === 2 ? expandYear(Number(yearText), month, day, today) : Number(yearText);
  return calendarDate(year > 2400 ? year - BUDDHIST_ERA_OFFSET : year, month, day);
}

/** Null when there is no such day. The year is in the Common Era. */
export function calendarDate(year: number, month: number, day: number): IsoDate | null {
  if (!(year >= 1900 && year <= 2100)) return null;

  // Date rolls impossible days over (31 Feb becomes 3 Mar), so compare back.
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/** "69" is 2569 BE and "26" is 2026 CE: keep whichever lands closer to today. */
function expandYear(shortYear: number, month: number, day: number, today: IsoDate): number {
  const distance = (year: number) => Math.abs(Date.UTC(year, month - 1, day) - Date.parse(today));
  const common = 2000 + shortYear;
  const buddhist = 2500 + shortYear - BUDDHIST_ERA_OFFSET;
  return distance(common) <= distance(buddhist) ? common : buddhist;
}

const SHORT_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** As people write it here: "24 ธ.ค. 2569". */
export const formatThaiDate = (date: IsoDate): string =>
  `${Number(date.slice(8))} ${formatThaiMonth(date.slice(0, 7))}`;

/** "2026-12" as "ธ.ค. 2569". */
export function formatThaiMonth(yearAndMonth: string): string {
  const [year, month] = yearAndMonth.split("-").map(Number);
  return `${SHORT_MONTHS[month - 1]} ${year + BUDDHIST_ERA_OFFSET}`;
}

/** "2026-12" as "ธันวาคม 2569". */
export function formatThaiMonthInFull(yearAndMonth: string): string {
  const [year, month] = yearAndMonth.split("-").map(Number);
  return `${MONTHS[month - 1][1]} ${year + BUDDHIST_ERA_OFFSET}`;
}

const WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/** "อาทิตย์ 27 ธ.ค.", with the year where the page does not name it. */
export function formatThaiDay(date: IsoDate, { year = false } = {}): string {
  const written = formatThaiDate(date);
  return `${WEEKDAYS[new Date(date).getUTCDay()]} ${year ? written : written.slice(0, -5)}`;
}

/** The month this many months later, or earlier when negative. */
export function addMonths(yearAndMonth: string, months: number): string {
  const [year, month] = yearAndMonth.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7);
}
