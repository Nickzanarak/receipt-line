import { z } from "zod";
import { isValidThaiTaxId, normalizeTaxId } from "@/lib/tax-id";

// What people tell about themselves and their business, when they sign up and later in the settings.

export const BUSINESS_TYPES = ["ร้านอาหาร/เครื่องดื่ม", "ค้าขาย", "ขายออนไลน์", "บริการ", "ฟรีแลนซ์", "อื่นๆ"];

/** A form as it arrives: anything can be missing. */
export type RawForm = Record<string, unknown>;

/**
 * As people see it: without characters that cannot be seen, and with every
 * letter written in one way, so that names can be compared. The joiner stays,
 * because some emoji are made with it.
 */
export const visible = (typed: string) =>
  typed
    .normalize("NFC")
    .replace(/(?!\u200d)\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();

export const text = (missing: string, max: number) =>
  z
    .string(missing)
    .transform(visible)
    .pipe(z.string().regex(/[\p{L}\p{N}]/u, missing).max(max, `ยาวได้ไม่เกิน ${max} ตัวอักษร`));

export const BUSINESS_FIELDS = {
  name: text("กรุณาใส่ชื่อของคุณ", 100),
  businessName: text("กรุณาใส่ชื่อธุรกิจ", 200),
  businessType: z
    .union([z.literal(""), z.enum(BUSINESS_TYPES)], "กรุณาเลือกจากรายการ")
    .nullish()
    .transform((type) => type || null),
  vat: z.enum(["yes", "no"], "กรุณาเลือกว่าจด VAT หรือยัง").transform((answer) => answer === "yes"),
  taxId: z
    .string()
    .nullish()
    .transform((typed, ctx) => {
      if (!typed?.trim()) return null;
      const digits = normalizeTaxId(typed);
      if (digits && isValidThaiTaxId(digits)) return digits;
      ctx.addIssue("เลขไม่ถูกต้อง ต้องเป็นตัวเลข 13 หลัก หรือเว้นว่างไว้ก่อนได้");
      return z.NEVER;
    }),
};

/** The first thing that is wrong with each field. */
export function wrongFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const { path, message } of error.issues) fields[String(path[0])] ??= message;
  return fields;
}
