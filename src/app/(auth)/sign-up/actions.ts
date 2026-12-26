"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signUp, type SignUpResult } from "@/accounts/sign-up";
import { type FormState, TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { requireNewcomer } from "@/auth/current";
import { HOME } from "@/auth/next-path";
import { sessionCookie } from "@/auth/session";
import { getDb } from "@/db/client";
import { logError } from "@/lib/log";

const CODE_PROBLEMS = {
  code_unknown: "ไม่พบรหัสเชิญนี้ กรุณาตรวจตัวอักษรอีกครั้ง",
  code_used: "รหัสเชิญนี้ถูกใช้ไปแล้ว หนึ่งรหัสใช้ได้หนึ่งธุรกิจ",
};

export async function submitSignUp(_: FormState, data: FormData): Promise<FormState> {
  const identity = await requireNewcomer();
  const values = valuesOf(data);
  let result: SignUpResult;
  try {
    result = await signUp(getDb(), identity, values);
  } catch (error) {
    logError("sign-up failed", error);
    return { values, fields: {}, problem: TRY_AGAIN };
  }
  if (!result.ok) {
    const { problem } = result;
    return { values, fields: problem === "invalid" ? result.fields : { code: CODE_PROBLEMS[problem] } };
  }
  (await cookies()).set(await sessionCookie({ userId: result.userId }));
  redirect(HOME);
}
