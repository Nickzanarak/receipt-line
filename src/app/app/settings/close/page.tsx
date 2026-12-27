import Link from "next/link";
import { Suspense } from "react";
import { DAYS_TO_CHANGE_MIND } from "@/accounts/close-account";
import { CloseForm } from "@/app/app/settings/close/close-forms";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";

export const metadata = { title: "ปิดบัญชี" };

export default function ClosePage() {
  return (
    <div className="max-w-xl">
      <BackLink href="/app/settings">ตั้งค่า</BackLink>
      <h1 className="mb-3 text-2xl font-bold">ปิดบัญชี</h1>
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Close />
      </Suspense>
    </div>
  );
}

async function Close() {
  const { businessName, closesOn } = await requireActor("/app/settings/close");
  const everything = (
    <Link href="/app/settings/everything" className="font-semibold text-brand underline">
      โหลดข้อมูลทั้งหมด
    </Link>
  );
  if (closesOn) {
    // The frame of the page says when, and has the button that takes it back.
    return <p className="rounded-card bg-card px-4 py-5">ปิดบัญชีแล้ว ก่อนถึงวันลบยัง{everything}ได้</p>;
  }
  return (
    <div className="space-y-5 rounded-card bg-card px-4 py-5">
      <div>
        <h2 className="font-bold">สิ่งที่จะถูกลบ</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>รายการทั้งหมด รวมถึงในถังขยะ</li>
          <li>รูปบิลและ PDF ทุกไฟล์</li>
          <li>ข้อมูลธุรกิจ ชื่อของคุณ และการเชื่อมกับ LINE</li>
        </ul>
      </div>
      <div>
        <h2 className="font-bold">ลบเมื่อไร</h2>
        <p className="mt-1">
          หลังปิดบัญชี ระบบรอ {DAYS_TO_CHANGE_MIND} วันเต็มก่อนลบ ระหว่างนั้นยกเลิกได้ แต่เพิ่มรายการไม่ได้
          เมื่อลบแล้วกู้คืนไม่ได้ และถ้าจะกลับมาใช้ต้องสมัครใหม่ด้วยรหัสเชิญใหม่
        </p>
      </div>
      <p>ถ้ายังต้องใช้บิลเหล่านี้ทำบัญชีหรือยื่นภาษี {everything}เก็บไว้ก่อน</p>
      <CloseForm businessName={businessName} />
    </div>
  );
}
