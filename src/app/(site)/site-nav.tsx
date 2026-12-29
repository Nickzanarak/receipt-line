"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition } from "react";

const PAGES = [
  { href: "/how", label: "วิธีใช้" },
  { href: "/contact", label: "ติดต่อ" },
  { href: "/login", label: "เข้าสู่ระบบ" },
];

/** The pen has underlined where you are, and moves along. */
export function SiteNav() {
  const path = usePathname();
  return (
    <nav aria-label="เมนู" className="-mx-2.5 flex flex-wrap">
      {PAGES.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="relative inline-flex min-h-11 items-center px-2.5 aria-[current=page]:font-bold"
        >
          <span className={path === href ? "" : "link"}>{label}</span>
          {path === href && (
            <ViewTransition name="site-mark" share="mark" default="none">
              <span aria-hidden="true" className="absolute inset-x-2 bottom-1.5 h-[3px] rounded-full bg-check" />
            </ViewTransition>
          )}
        </Link>
      ))}
    </nav>
  );
}
