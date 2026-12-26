"use client";

/** What somebody sees when a page breaks. What went wrong is in the server's log. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold">ระบบขัดข้องชั่วคราว</h1>
      <p className="mt-2 text-neutral-600">ข้อมูลที่บันทึกไว้แล้วไม่หาย กรุณาลองอีกครั้ง</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-6 w-full rounded-lg bg-neutral-900 px-4 py-3 font-semibold text-white"
      >
        ลองอีกครั้ง
      </button>
    </main>
  );
}
