import Link from "next/link";
import type { ReactNode } from "react";
import { SiteNav } from "@/app/(site)/site-nav";
import { Clip } from "@/components/clip";
import { BillIcon } from "@/components/icons";
import { NAME, site } from "@/site/site";

const FOOT = "inline-flex min-h-11 items-center px-2.5";

/** The frame of the pages that anybody can read. */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[82rem] flex-col overflow-x-clip px-4 sm:px-10">
      <div aria-hidden="true" className="read-so-far" />
      <header style={{ viewTransitionName: "site-frame" }} className="bg-paper">
        <div className="flex flex-wrap items-center justify-between gap-x-4 py-3">
          <Link href="/" className="group inline-flex min-h-11 items-center gap-2 text-xl font-bold">
            <BillIcon className="size-6 transition-[rotate] duration-300 ease-settle group-hover:-rotate-12" />
            {NAME}
          </Link>
          <SiteNav />
        </div>
        {!site.isLive && <p className="font-pen text-check">เว็บนี้ใช้ทดสอบระบบ ยังไม่เปิดให้ลูกค้าใช้งาน</p>}
      </header>
      <main className="flex-1 pt-6 pb-10">{children}</main>
      <div aria-hidden="true" className="relative -mb-[1.5px] h-20 overflow-x-clip">
        <span className="stroll absolute bottom-0">
          <Clip pose="walk" className="block w-full" />
        </span>
      </div>
      <footer className="flex flex-wrap items-center gap-x-2 border-t-[1.5px] border-ink py-4 text-sm">
        <span className="mr-auto text-quiet">{site.operator ? `${NAME} ให้บริการโดย ${site.operator}` : NAME}</span>
        <Link href="/privacy" className={FOOT}>
          <span className="link">นโยบายข้อมูลส่วนบุคคล</span>
        </Link>
        <Link href="/terms" className={FOOT}>
          <span className="link">ข้อกำหนดการใช้งาน</span>
        </Link>
      </footer>
    </div>
  );
}
