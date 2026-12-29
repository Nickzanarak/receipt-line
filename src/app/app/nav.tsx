"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition } from "react";
import { ChartIcon, ListIcon, PlusIcon, SettingsIcon } from "@/components/icons";

const ADD = "/app/entries/new";
const PAGES = [
  { href: "/app", label: "ภาพรวม", Icon: ChartIcon, isHere: (path: string) => path === "/app" },
  { href: ADD, label: "เพิ่ม", Icon: PlusIcon, isHere: (path: string) => path === ADD },
  { href: "/app/entries", label: "รายการ", Icon: ListIcon, isHere: (path: string) => path.startsWith("/app/entries") && path !== ADD },
  { href: "/app/settings", label: "ตั้งค่า", Icon: SettingsIcon, isHere: (path: string) => /^\/app\/(settings|trash|owner)/.test(path) },
];

export const Nav = () => <NavLinks path={usePathname()} />;

/** The links, before it is known which page this is as well. The red mark moves to where you go. */
export function NavLinks({ path }: { path: string }) {
  return (
    <ul className="flex lg:flex-col">
      {PAGES.map(({ href, label, Icon, isHere }) => (
        <li key={href} className="relative flex-1">
          <Link
            href={href}
            aria-current={isHere(path) ? "page" : undefined}
            className={`group flex min-h-15 flex-col items-center justify-center gap-0.5 text-sm aria-[current=page]:font-bold lg:min-h-13 lg:flex-row lg:justify-start lg:gap-3 lg:px-5 lg:text-base ${
              href === ADD ? "bg-ink text-paper transition-colors hover:bg-brand lg:mx-3 lg:my-2 lg:rounded-control lg:px-4" : "text-quiet hover:text-ink aria-[current=page]:text-ink"
            }`}
          >
            <Icon className="size-6 transition-[scale,rotate] duration-300 ease-settle group-hover:-rotate-8 group-active:scale-75" />
            {label}
          </Link>
          {isHere(path) && (
            <ViewTransition name="app-mark" share="mark" default="none">
              <span aria-hidden="true" className="absolute inset-x-3 -top-[3px] h-[5px] rounded-full bg-check lg:inset-y-2.5 lg:right-auto lg:left-0 lg:h-auto lg:w-[5px]" />
            </ViewTransition>
          )}
        </li>
      ))}
    </ul>
  );
}
