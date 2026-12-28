"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import { logError } from "@/lib/log";
import { toArabicDigits } from "@/lib/thai-digits";
import { type Customer, changeCustomer, forgetWaiting, giveInvite, setBudget, takeBackInvite } from "@/service/owner";

// The database refuses everybody but the owner of the service.

export interface OwnerState {
  /** How often it was sent. The field is made anew each time. */
  tries: number;
  /** What the field says now. */
  value?: string;
  problem?: string;
  done?: true;
}

const Id = z.uuid();
const Status = z.enum(["active", "suspended"]);
const Quota = z.string().regex(/^\d{1,5}$/).transform(Number);
const Budget = z.string().regex(/^\d{1,4}(\.\d{1,2})?$/).transform(Number).pipe(z.number().max(1000));
const NO_CUSTOMER = "ไม่พบลูกค้ารายนี้แล้ว";

const typedIn = (data: FormData) => {
  const value = data.get("value");
  return typeof value === "string" ? value : "";
};
/** A comma only counts between thousands. "1,50" may be meant as 1.50, and must not become 150. */
const digits = (text: string) =>
  toArabicDigits(text)
    .replace(/[\s$]/g, "")
    .replace(/,(?=\d{3}(?!\d))/g, "");

export async function saveQuota(id: string, last: OwnerState, data: FormData): Promise<OwnerState> {
  const value = typedIn(data);
  const quota = Quota.safeParse(digits(value));
  if (!quota.success) return refuse(last, "ใส่เป็นจำนวนเต็ม ตั้งแต่ 0 ถึง 99,999", value);
  return change(last, String(quota.data), async (tx) =>
    Id.safeParse(id).success && (await changeCustomer(tx, id, { quota: quota.data })) ? null : NO_CUSTOMER,
  );
}

export async function setStatus(id: string, status: Customer["status"], last: OwnerState): Promise<OwnerState> {
  return change(last, undefined, async (tx) =>
    Id.safeParse(id).success && (await changeCustomer(tx, id, { status: Status.parse(status) })) ? null : NO_CUSTOMER,
  );
}

export async function saveBudget(last: OwnerState, data: FormData): Promise<OwnerState> {
  const value = typedIn(data);
  const budget = Budget.safeParse(digits(value));
  if (!budget.success) return refuse(last, "ใส่เป็นดอลลาร์ ตั้งแต่ 0 ถึง 1,000 เช่น 1.50", value);
  return change(last, budget.data.toFixed(2), async (tx) => {
    await setBudget(tx, budget.data);
    return null;
  });
}

/** For this person on the waiting list, or for anybody. */
export async function giveCode(waitingId: string | null, last: OwnerState): Promise<OwnerState> {
  return change(last, undefined, async (tx) =>
    (waitingId === null || Id.safeParse(waitingId).success) && (await giveInvite(tx, waitingId))
      ? null
      : "คนนี้มีรหัสแล้ว หรือสมัครไปแล้ว",
  );
}

export async function takeBackCode(id: string, last: OwnerState): Promise<OwnerState> {
  return change(last, undefined, async (tx) =>
    Id.safeParse(id).success && (await takeBackInvite(tx, id)) ? null : "รหัสนี้ถูกใช้หรือยกเลิกไปแล้ว",
  );
}

export async function forget(id: string, last: OwnerState): Promise<OwnerState> {
  return change(last, undefined, async (tx) =>
    Id.safeParse(id).success && (await forgetWaiting(tx, id)) ? null : "คนนี้สมัครไปแล้ว หรือถูกลบไปแล้ว",
  );
}

/** Before anything else, so that a stranger is not told what a number should look like. */
async function refuse(last: OwnerState, problem: string, value?: string): Promise<OwnerState> {
  await requireActor("/app/owner");
  return { tries: last.tries + 1, value, problem };
}

/** `run` says what is in the way, or null when it is done. */
async function change(
  last: OwnerState,
  value: string | undefined,
  run: (tx: Tx) => Promise<string | null>,
): Promise<OwnerState> {
  const { userId } = await requireActor("/app/owner");
  const tries = last.tries + 1;
  try {
    const problem = await withScope(getDb(), { userId }, run);
    if (problem) return { tries, value, problem };
    refresh();
    return { tries, value, done: true };
  } catch (error) {
    logError("a change by the owner of the service failed", error);
    return { tries, value, problem: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
}
