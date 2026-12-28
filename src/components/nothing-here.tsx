import Link from "next/link";

/** For an address that leads nowhere, or not for this person. */
export const NothingHere = () => (
  <>
    <h1 className="text-2xl font-bold">ไม่พบหน้านี้</h1>
    <p className="mt-2 text-quiet">ลิงก์อาจพิมพ์ไม่ครบ หรือหน้านี้ไม่มีแล้ว</p>
    <Link href="/app" className="mt-4 inline-flex min-h-11 items-center font-semibold text-brand underline">
      ไปหน้าภาพรวม
    </Link>
  </>
);
