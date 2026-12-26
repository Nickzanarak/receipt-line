import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";
import { normalizeCode } from "@/accounts/invites";
import { POLICY_VERSIONS } from "@/accounts/policies";
import type { Identity } from "@/auth/session";
import { type Db, withScope } from "@/db/scope";
import { isValidThaiTaxId, normalizeTaxId } from "@/lib/tax-id";

export const BUSINESS_TYPES = ["ร้านอาหาร/เครื่องดื่ม", "ค้าขาย", "ขายออนไลน์", "บริการ", "ฟรีแลนซ์", "อื่นๆ"];

/** A form as it arrives: anything can be missing. */
type RawForm = Record<string, unknown>;
type Invalid = { ok: false; problem: "invalid"; fields: Record<string, string> };
export type SignUpResult =
  | { ok: true; userId: string }
  | { ok: false; problem: "code_unknown" | "code_used" }
  | Invalid;

/**
 * As people see it: without characters that cannot be seen, and with every
 * letter written in one way, so that names can be compared. The joiner stays,
 * because some emoji are made with it.
 */
const visible = (typed: string) =>
  typed
    .normalize("NFC")
    .replace(/(?!\u200d)\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim();

const text = (missing: string, max: number) =>
  z
    .string(missing)
    .transform(visible)
    .pipe(z.string().regex(/[\p{L}\p{N}]/u, missing).max(max, `ยาวได้ไม่เกิน ${max} ตัวอักษร`));
/** An email address, or as many digits as a phone number has. */
const isReachable = (contact: string) =>
  /[^\s@]@[^\s@]+\.[^\s@]/.test(contact) || (contact.match(/\p{Nd}/gu) ?? []).length >= 9;
const accepted = (missing: string) => z.literal("on", missing);

const SignUpForm = z.object({
  code: z.string("กรุณาใส่รหัสเชิญ").transform(normalizeCode).pipe(z.string().min(1, "กรุณาใส่รหัสเชิญ")),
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
  terms: accepted("ต้องยอมรับข้อกำหนดการใช้งานก่อน"),
  privacy: accepted("ต้องยอมรับนโยบายข้อมูลส่วนบุคคลก่อน"),
});

const WaitingForm = z.object({
  name: text("กรุณาใส่ชื่อของคุณ", 100),
  contact: text("กรุณาใส่เบอร์โทรหรืออีเมล", 200).refine(
    isReachable,
    "กรุณาใส่เบอร์โทรให้ครบทุกหลัก หรืออีเมลที่มี @",
  ),
});

/**
 * Turns an invite code into an account. The database does all of it in one go
 * (private.sign_up), for whoever the scope says is logging in: either
 * everything is there afterwards, or nothing and the code still works.
 */
export async function signUp(db: Db, identity: Identity, raw: RawForm): Promise<SignUpResult> {
  const form = SignUpForm.safeParse(raw);
  if (!form.success) return invalid(form.error);
  const { code, name, businessName, businessType, vat, taxId } = form.data;

  const [{ problem, user_id: userId }] = await call<{ problem: string | null; user_id: string }>(
    db,
    identity,
    sql`select problem, user_id from private.sign_up(
      ${code}, ${name}, ${businessName}, ${businessType}, ${vat}, ${taxId},
      ${JSON.stringify(DEFAULT_CATEGORIES)}::jsonb, ${JSON.stringify(POLICY_VERSIONS)}::jsonb)`,
  );
  if (problem === "code_unknown" || problem === "code_used") return { ok: false, problem };
  return { ok: true, userId };
}

/** Notes somebody who has no code yet. Once per person, with what they told us last. */
export async function joinWaitingList(
  db: Db,
  identity: Identity,
  raw: RawForm,
): Promise<{ ok: true } | Invalid> {
  const form = WaitingForm.safeParse(raw);
  if (!form.success) return invalid(form.error);
  const { name, contact } = form.data;
  await call(db, identity, sql`select private.join_waiting_list(${name}, ${contact})`);
  return { ok: true };
}

/** The two drivers we use give rows in a different shape. */
async function call<T>(db: Db, identity: Identity, statement: SQL): Promise<T[]> {
  const result = await withScope(db, { identity }, (tx) => tx.execute(statement));
  return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as T[];
}

/** The first thing that is wrong with each field. */
function invalid(error: z.ZodError): Invalid {
  const fields: Record<string, string> = {};
  for (const { path, message } of error.issues) fields[String(path[0])] ??= message;
  return { ok: false, problem: "invalid", fields };
}
