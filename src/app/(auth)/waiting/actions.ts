"use server";

import { joinWaitingList } from "@/accounts/sign-up";
import { type FormState, valuesOf } from "@/app/(auth)/form-state";
import { requireNewcomer } from "@/auth/current";
import { getDb } from "@/db/client";

export async function submitWaiting(_: FormState, data: FormData): Promise<FormState> {
  const identity = await requireNewcomer();
  const values = valuesOf(data);
  const result = await joinWaitingList(getDb(), identity, values);
  return result.ok ? { values, fields: {}, done: true } : { values, fields: result.fields };
}
