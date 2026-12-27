"use server";

import { refresh } from "next/cache";
import { closeAccount, keepAccount } from "@/accounts/close-account";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { logError } from "@/lib/log";

export interface CloseState {
  /** What was typed, after something was wrong. */
  name?: string;
  problem?: string;
}

const HERE = "/app/settings/close";

export async function close(_: CloseState, data: FormData): Promise<CloseState> {
  const actor = await requireActor(HERE);
  const typed = data.get("name");
  const name = typeof typed === "string" ? typed : "";
  try {
    const result = await withScope(getDb(), { userId: actor.userId }, (tx) => closeAccount(tx, actor, name));
    if (!result.ok) return { name, problem: "ชื่อไม่ตรงกับชื่อธุรกิจ จึงยังไม่ได้ปิดบัญชี" };
  } catch (error) {
    logError("closing an account failed", error);
    return { name, problem: "ปิดบัญชีไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
  refresh();
  return {};
}

export async function keep(): Promise<CloseState> {
  const actor = await requireActor(HERE);
  try {
    const kept = await withScope(getDb(), { userId: actor.userId }, (tx) => keepAccount(tx, actor));
    if (!kept && actor.closesOn) return { problem: "ถึงกำหนดลบแล้ว จึงยกเลิกไม่ได้" };
  } catch (error) {
    logError("keeping an account failed", error);
    return { problem: "ยกเลิกไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
  refresh();
  return {};
}
