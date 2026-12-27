import Link from "next/link";
import { RightIcon } from "@/components/icons";

export const metadata = { title: "ตั้งค่า" };

const PAGES = [
  { href: "/app/settings/categories", title: "หมวด", about: "เพิ่ม เปลี่ยนชื่อ หรือลบหมวดรายรับและรายจ่าย" },
  { href: "/app/trash", title: "ถังขยะ", about: "กู้คืนรายการที่ลบไปไม่เกิน 30 วัน" },
];

// The shop, downloading everything and closing the account come in task 8 of part D.
export default function SettingsPage() {
  return (
    <div className="max-w-xl">
      <h1 className="mb-3 text-2xl font-bold">ตั้งค่า</h1>
      <ul className="divide-y divide-line overflow-hidden rounded-card bg-card">
        {PAGES.map(({ href, title, about }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-18 items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block font-semibold">{title}</span>
                <span className="block text-sm text-quiet">{about}</span>
              </span>
              <RightIcon className="size-5" />
            </Link>
          </li>
        ))}
      </ul>
      <form action="/api/auth/logout" method="post" className="mt-6">
        <button type="submit" className="min-h-12 w-full rounded-control bg-card font-semibold text-brand">
          ออกจากระบบ
        </button>
      </form>
    </div>
  );
}
