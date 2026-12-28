"use server";

import { refresh } from "next/cache";
import { acceptPolicies } from "@/accounts/accept-policies";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { logError } from "@/lib/log";

export interface AcceptState {
  problem?: string;
}

export async function accept(shown: Record<string, string>): Promise<AcceptState> {
  const { userId } = await requireActor();
  try {
    const { privacy, terms } = shown;
    const isCurrent = await withScope(getDb(), { userId }, (tx) => acceptPolicies(tx, userId, { privacy, terms }));
    if (!isCurrent) return { problem: "มีฉบับใหม่กว่าที่หน้านี้แสดง กรุณาโหลดหน้านี้ใหม่แล้วอ่านอีกครั้ง" };
  } catch (error) {
    logError("accepting the policies failed", error);
    return { problem: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
  refresh();
  return {};
}
