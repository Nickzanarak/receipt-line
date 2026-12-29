"use client";

/** When a part of the web app breaks, or cannot be loaded. The menu stays. */
export default function AppErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="slip max-w-xl">
      <h1 className="text-4xl leading-snug font-bold">เปิดหน้านี้ไม่สำเร็จ</h1>
      <p className="mt-2">ข้อมูลที่บันทึกไว้แล้วไม่หาย กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p>
      <button type="button" onClick={() => retry()} className="mt-5 btn btn-main w-full">
        ลองอีกครั้ง
      </button>
    </div>
  );
}
