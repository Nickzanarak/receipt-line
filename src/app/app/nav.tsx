"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartIcon, ListIcon, PlusIcon, SettingsIcon } from "@/components/icons";

const ADD = "/app/entries/new";
const PAGES = [
  { href: "/app", label: "ภาพรวม", Icon: ChartIcon, isHere: (path: string) => path === "/app" },
  { href: ADD, label: "เพิ่ม", Icon: PlusIcon, isHere: (path: string) => path === ADD },
  { href: "/app/entries", label: "รายการ", Icon: ListIcon, isHere: (path: string) => path.startsWith("/app/entries") && path !== ADD },
  { href: "/app/settings", label: "ตั้งค่า", Icon: SettingsIcon, isHere: (path: string) => /^\/app\/(settings|trash|owner)/.test(path) },
];

export const Nav = () => <NavLinks path={usePathname()} />;

/** The links, before it is known which page this is as well. */
export function NavLinks({ path }: { path: string }) {
  return (
    <ul className="flex lg:flex-col">
      {PAGES.map(({ href, label, Icon, isHere }) => (
        <li key={href} className="flex-1">
          <Link
            href={href}
            aria-current={isHere(path) ? "page" : undefined}
            className="flex min-h-15 flex-col items-center justify-center gap-0.5 text-sm text-quiet aria-[current=page]:font-bold aria-[current=page]:text-brand lg:min-h-13 lg:flex-row lg:justify-start lg:gap-3 lg:px-5 lg:text-base"
          >
            <Icon />
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
