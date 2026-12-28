import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";
import { BUSINESS_FIELDS, type RawForm, text, wrongFields } from "@/accounts/fields";
import { normalizeCode } from "@/accounts/invites";
import { POLICY_VERSIONS, type PolicyDocument } from "@/accounts/policies";
import type { Identity } from "@/auth/session";
import { type Db, rowsOf, withScope } from "@/db/scope";

type Invalid = { ok: false; problem: "invalid"; fields: Record<string, string> };
export type SignUpResult =
  | { ok: true; userId: string }
  | { ok: false; problem: "code_unknown" | "code_used" }
  | Invalid;

/** An email address, or as many digits as a phone number has. */
const isReachable = (contact: string) =>
  /[^\s@]@[^\s@]+\.[^\s@]/.test(contact) || (contact.match(/\p{Nd}/gu) ?? []).length >= 9;
/** The boxes send the version that the page has a link to, which must still be the one on the site. */
const accepted = (document: PolicyDocument, missing: string) =>
  z.string(missing).refine((shown) => shown === POLICY_VERSIONS[document], "มีฉบับใหม่กว่าที่หน้านี้แสดง กรุณาโหลดหน้านี้ใหม่แล้วอ่านอีกครั้ง");

const SignUpForm = z.object({
  code: z.string("กรุณาใส่รหัสเชิญ").transform(normalizeCode).pipe(z.string().min(1, "กรุณาใส่รหัสเชิญ")),
  ...BUSINESS_FIELDS,
  terms: accepted("terms", "ต้องยอมรับข้อกำหนดการใช้งานก่อน"),
  privacy: accepted("privacy", "ต้องยอมรับนโยบายข้อมูลส่วนบุคคลก่อน"),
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

/** Whether whoever is logging in is on the waiting list already. */
export async function isWaiting(db: Db, identity: Identity): Promise<boolean> {
  const [{ waiting }] = await call<{ waiting: boolean }>(db, identity, sql`select private.is_waiting() as waiting`);
  return waiting;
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

const call = async <T>(db: Db, identity: Identity, statement: SQL): Promise<T[]> =>
  rowsOf<T>(await withScope(db, { identity }, (tx) => tx.execute(statement)));

const invalid = (error: z.ZodError): Invalid => ({ ok: false, problem: "invalid", fields: wrongFields(error) });
