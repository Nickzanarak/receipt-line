import Link from "next/link";
import type { ReactNode } from "react";
import { BillIcon } from "@/components/icons";
import { NAME, site } from "@/site/site";

const LINK = "inline-flex min-h-11 items-center px-2.5 font-semibold text-brand hover:underline";

/** The frame of the pages that anybody can read. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-4 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-x-4 py-3">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-xl font-bold text-brand">
          <BillIcon />
          {NAME}
        </Link>
        <nav aria-label="เมนู" className="-mx-2.5 flex flex-wrap">
          <Link href="/how" className={LINK}>
            วิธีใช้
          </Link>
          <Link href="/contact" className={LINK}>
            ติดต่อ
          </Link>
          <Link href="/login" className={LINK}>
            เข้าสู่ระบบ
          </Link>
        </nav>
      </header>
      {!site.isLive && <p className="rounded-control bg-check-paper px-4 py-2 text-sm text-check">เว็บนี้ใช้ทดสอบระบบ ยังไม่เปิดให้ลูกค้าใช้งาน</p>}
      <main className="flex-1 pt-6 pb-16 sm:pt-12">{children}</main>
      <footer className="flex flex-wrap items-center gap-x-2 border-t border-field/40 py-4 text-sm">
        <span className="mr-auto text-quiet">{site.operator ? `${NAME} ให้บริการโดย ${site.operator}` : NAME}</span>
        <Link href="/privacy" className={LINK}>
          นโยบายข้อมูลส่วนบุคคล
        </Link>
        <Link href="/terms" className={LINK}>
          ข้อกำหนดการใช้งาน
        </Link>
      </footer>
    </div>
  );
}
