import { Suspense } from "react";
import { WaitingForm } from "@/app/(auth)/waiting/waiting-form";
import { requireNewcomer } from "@/auth/current";

export default function WaitingPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">ลงชื่อรอคิว</h1>
      <p className="mt-2 text-neutral-600">ช่วงแรกเปิดรับจำนวนจำกัด ผู้ที่ลงชื่อไว้จะได้รหัสเชิญตามคิว</p>
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Waiting />
      </Suspense>
    </>
  );
}

async function Waiting() {
  return <WaitingForm name={(await requireNewcomer()).name ?? ""} />;
}
