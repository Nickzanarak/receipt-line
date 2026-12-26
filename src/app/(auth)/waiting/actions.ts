"use server";

import { joinWaitingList } from "@/accounts/sign-up";
import { type FormState, TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { requireNewcomer } from "@/auth/current";
import { getDb } from "@/db/client";
import { logError } from "@/lib/log";

export async function submitWaiting(_: FormState, data: FormData): Promise<FormState> {
  const identity = await requireNewcomer();
  const values = valuesOf(data);
  try {
    const result = await joinWaitingList(getDb(), identity, values);
    return result.ok ? { values, fields: {}, done: true } : { values, fields: result.fields };
  } catch (error) {
    logError("waiting list failed", error);
    return { values, fields: {}, problem: TRY_AGAIN };
  }
}
