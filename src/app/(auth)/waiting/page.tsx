import { Suspense } from "react";
import { isWaiting } from "@/accounts/sign-up";
import { WaitingForm } from "@/app/(auth)/waiting/waiting-form";
import { requireNewcomer } from "@/auth/current";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/pen";
import { getDb } from "@/db/client";

export default function WaitingPage() {
  return (
    <>
      <h1 className="text-4xl leading-snug font-bold">ลงชื่อรอคิว</h1>
      <p className="mt-2 text-quiet">ช่วงแรกเปิดรับจำนวนจำกัด ผู้ที่ลงชื่อไว้จะได้รหัสเชิญตามคิว</p>
      <Suspense fallback={<Loading className="mt-6" />}>
        <Waiting />
      </Suspense>
    </>
  );
}

async function Waiting() {
  const identity = await requireNewcomer();
  return (
    <>
      {(await isWaiting(getDb(), identity)) && (
        <Notice className="mt-4">คุณลงชื่อไว้แล้ว ไม่ต้องลงซ้ำ ถ้าเบอร์หรืออีเมลเปลี่ยน กรอกใหม่ได้ที่นี่</Notice>
      )}
      <WaitingForm name={identity.name ?? ""} />
    </>
  );
}
