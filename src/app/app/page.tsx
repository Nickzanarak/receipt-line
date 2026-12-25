import { Suspense } from "react";
import { requireActor } from "@/auth/current";

// The list of entries comes in part D.
export default function AppPage() {
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Welcome />
      </Suspense>
      <form action="/api/auth/logout" method="post" className="mt-8">
        <button type="submit" className="underline">
          ออกจากระบบ
        </button>
      </form>
    </main>
  );
}

async function Welcome() {
  const { businessName, suspended } = await requireActor();
  return (
    <>
      <h1 className="text-2xl font-semibold">{businessName}</h1>
      {suspended && (
        <p role="alert" className="mt-4 rounded-lg bg-amber-100 px-4 py-3 text-amber-950">
          บัญชีนี้ถูกระงับชั่วคราว ยังเปิดดูและดาวน์โหลดข้อมูลได้ แต่เพิ่มรายการไม่ได้
        </p>
      )}
      <p className="mt-2 text-neutral-600">เข้าสู่ระบบแล้ว หน้ารายการกำลังสร้าง</p>
    </>
  );
}
