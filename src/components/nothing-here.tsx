import Link from "next/link";

/** For an address that leads nowhere, or not for this person. */
export const NothingHere = () => (
  <>
    <h1 className="text-3xl leading-snug font-bold">ไม่พบหน้านี้</h1>
    <p className="mt-2 text-quiet">ลิงก์อาจพิมพ์ไม่ครบ หรือหน้านี้ไม่มีแล้ว</p>
    <Link href="/app" className="link mt-4 inline-flex min-h-11 items-center font-semibold">
      ไปหน้าภาพรวม
    </Link>
  </>
);
