"use client";

/** When a part of the web app breaks, or cannot be loaded. The menu stays. */
export default function AppErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="max-w-xl rounded-card bg-card px-5 py-6">
      <h1 className="text-2xl font-bold">เปิดหน้านี้ไม่สำเร็จ</h1>
      <p className="mt-2">ข้อมูลที่บันทึกไว้แล้วไม่หาย กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
      <button type="button" onClick={() => retry()} className="mt-5 min-h-12 w-full rounded-control bg-brand px-4 font-semibold text-white">
        ลองอีกครั้ง
      </button>
    </div>
  );
}
