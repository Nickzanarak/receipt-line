import { toArabicDigits } from "@/lib/thai-digits";

/** Money as a whole number of satang (1 baht = 100 satang). Never fractional. */
export type Satang = number;

const CURRENCY = /฿|บาท(?:ถ้วน)?|THB|baht|\bbt\b\.?/gi;
/** After the baht come the satang, or a dash for none: "1,250.-" or "1,250=" */
const AMOUNT = /^([-+]?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2})|[.,\s]*[-=])?$/;

/** Reads a printed baht amount. Returns null rather than guessing. */
export function parseBaht(text: string): Satang | null {
  const cleaned = toArabicDigits(text)
    .replace(CURRENCY, "")
    .trim();
  const match = AMOUNT.exec(cleaned);
  if (!match) return null;

  const [, sign, baht, decimals = ""] = match;
  const satang = Number(baht.replaceAll(",", "") + decimals.padEnd(2, "0"));
  if (!Number.isSafeInteger(satang)) return null;
  return sign === "-" && satang !== 0 ? -satang : satang;
}

/**
 * An amount that somebody typed. Longer numbers, and those with a leading 0,
 * are those of phones and accounts.
 */
export function parseTypedBaht(text: string): Satang | null {
  const word = toArabicDigits(text).trim();
  if (/^[-+]?0\d/.test(word) || word.replace(/\..*/, "").replace(/\D/g, "").length > 8) return null;
  return parseBaht(word);
}

/** "5 พัน" and "1.5k": the number alone is not the amount. */
export const IN_WORDS = /\d\s*(?:ร้อย|พัน(?!ธุ์)|หมื่น|แสน|ล้าน|k(?![a-z]))/i;

export function formatBaht(value: Satang): string {
  const digits = String(Math.abs(value)).padStart(3, "0");
  const baht = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${value < 0 ? "-" : ""}${baht}.${digits.slice(-2)}`;
}
