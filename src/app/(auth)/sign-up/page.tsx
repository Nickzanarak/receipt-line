import { Suspense } from "react";
import { BUSINESS_TYPES } from "@/accounts/fields";
import { SignUpForm } from "@/app/(auth)/sign-up/sign-up-form";
import { sessionFor } from "@/auth/actor";
import { requireNewcomer } from "@/auth/current";
import { LineButton } from "@/components/line-button";
import { Loading } from "@/components/pen";
import { getDb } from "@/db/client";

export default function SignUpPage() {
  return (
    <>
      <h1 className="text-4xl leading-snug font-bold">สมัครใช้งาน</h1>
      <Suspense fallback={<Loading className="mt-6" />}>
        <SignUp />
      </Suspense>
    </>
  );
}

async function SignUp() {
  const identity = await requireNewcomer();
  // They signed up on their phone, and this computer does not know yet.
  if ("userId" in (await sessionFor(getDb(), identity))) {
    return (
      <>
        <p className="mt-4">บัญชี LINE นี้สมัครไว้แล้ว</p>
        <LineButton>เข้าสู่ระบบด้วย LINE</LineButton>
      </>
    );
  }
  return (
    <>
      <SignUpForm name={identity.name ?? ""} businessTypes={BUSINESS_TYPES} />
      <p className="mt-6">
        ยังไม่มีรหัสเชิญ?{" "}
        <a href="/waiting" className="link">
          ลงชื่อรอคิว
        </a>
      </p>
    </>
  );
}
