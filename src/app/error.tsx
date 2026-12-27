"use client";

import { Sheet } from "@/components/sheet";

/** What somebody sees when a page breaks. What went wrong is in the server's log. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Sheet>
      <h1 className="text-2xl font-semibold">ระบบขัดข้องชั่วคราว</h1>
      <p className="mt-2 text-quiet">ข้อมูลที่บันทึกไว้แล้วไม่หาย กรุณาลองอีกครั้ง</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-6 w-full rounded-control bg-brand px-4 py-3 font-semibold text-white"
      >
        ลองอีกครั้ง
      </button>
    </Sheet>
  );
}
