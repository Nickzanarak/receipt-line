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

export async function accept(): Promise<AcceptState> {
  const { userId } = await requireActor();
  try {
    await withScope(getDb(), { userId }, (tx) => acceptPolicies(tx, userId));
  } catch (error) {
    logError("accepting the policies failed", error);
    return { problem: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
  refresh();
  return {};
}
