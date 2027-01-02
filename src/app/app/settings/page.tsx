import Link from "next/link";
import { Suspense } from "react";
import { currentActor } from "@/auth/current";
import { RightIcon } from "@/components/icons";
import { DEEPER, Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { KEEP_DAYS } from "@/entries/allowance";
import { isServiceOwner } from "@/service/owner";

export const metadata = { title: "ตั้งค่า" };

const PAGES = [
  { href: "/app/settings/business", title: "ข้อมูลธุรกิจ", about: "ชื่อ ประเภทธุรกิจ VAT และเลขผู้เสียภาษี" },
  { href: "/app/settings/categories", title: "หมวด", about: "เพิ่ม เปลี่ยนชื่อ หรือลบหมวดรายรับและรายจ่าย" },
  { href: "/app/settings/monthly", title: "รายการประจำ", about: "ค่าเช่า ค่าเน็ต เงินเดือน ตั้งครั้งเดียว ระบบจดให้ทุกเดือน" },
  { href: "/app/settings/reminders", title: "การเตือน", about: "เลือกว่าจะให้บอทเตือนบิลและสรุปปิดเดือนใน LINE ไหม" },
  { href: "/app/trash", title: "ถังขยะ", about: `กู้คืนรายการที่ลบไปไม่เกิน ${KEEP_DAYS} วัน` },
  { href: "/app/settings/everything", title: "โหลดข้อมูลทั้งหมด", about: "รายการทั้งหมดเป็น Excel พร้อมรูปบิลทุกใบ" },
  { href: "/app/settings/close", title: "ปิดบัญชี", about: "ลบข้อมูลทั้งหมดของธุรกิจนี้" },
];

const Line = ({ href, title, about }: (typeof PAGES)[number]) => (
  <li>
    <Link href={href} transitionTypes={DEEPER} className="group flex min-h-18 items-center justify-between gap-3 py-3">
      <span>
        <span className="block text-lg font-semibold transition-colors group-hover:text-brand">{title}</span>
        <span className="block text-sm text-quiet">{about}</span>
      </span>
      <RightIcon className="size-5 transition-[translate] duration-300 ease-settle group-hover:translate-x-1.5" />
    </Link>
  </li>
);

/** Only the owner of the service sees this line. */
async function ForOwner() {
  const actor = await currentActor();
  if (!actor || !(await withScope(getDb(), { userId: actor.userId }, isServiceOwner))) return null;
  return <Line href="/app/owner" title="เจ้าของระบบ" about="ลูกค้า ค่า AI งานที่ล้ม และรหัสเชิญ" />;
}

export default function SettingsPage() {
  return (
    <Turn>
      <div className="max-w-xl">
        <h1 className="mb-3 text-4xl leading-snug font-bold">ตั้งค่า</h1>
        <ul className="divide-y divide-line border-y-[1.5px] border-ink">
          <Suspense>
            <ForOwner />
          </Suspense>
          {PAGES.map((page) => (
            <Line key={page.href} {...page} />
          ))}
        </ul>
        <form action="/api/auth/logout" method="post" className="mt-6">
          <button type="submit" className="btn btn-line w-full">
            ออกจากระบบ
          </button>
        </form>
      </div>
    </Turn>
  );
}
