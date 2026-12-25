import { toArabicDigits } from "@/lib/thai-digits";

/** Removes spaces and dashes. Returns null unless exactly 13 digits remain. */
export function normalizeTaxId(text: string): string | null {
  const digits = toArabicDigits(text).replace(/[\s-]/g, "");
  return /^\d{13}$/.test(digits) ? digits : null;
}

/** Checks the last digit of a Thai tax ID, which is a checksum of the first 12. */
export function isValidThaiTaxId(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  const sum = [...digits.slice(0, 12)].reduce((acc, d, i) => acc + Number(d) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}
