"use client";

import { Sheet } from "@/components/sheet";

/** What somebody sees when a page breaks. What went wrong is in the server's log. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Sheet pose="lost">
      <h1 className="text-4xl leading-snug font-bold">ระบบขัดข้องชั่วคราว</h1>
      <p className="mt-2 text-quiet">ข้อมูลที่บันทึกไว้แล้วไม่หาย กรุณาลองอีกครั้ง</p>
      <button
        type="button"
        onClick={() => retry()}
        className="btn btn-main mt-6 w-full"
      >
        ลองอีกครั้ง
      </button>
    </Sheet>
  );
}
