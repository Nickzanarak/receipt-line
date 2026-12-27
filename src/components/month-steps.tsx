import Link from "next/link";
import type { ReactNode } from "react";
import { LeftIcon, RightIcon } from "@/components/icons";
import { addMonths, formatThaiMonthInFull } from "@/lib/thai-date";

/** The month that is shown, "2026-12", between arrows to the ones beside it. */
export function MonthSteps({ month, linkTo }: { month: string; linkTo: (month: string) => string }) {
  const step = (by: number, label: string, icon: ReactNode) => (
    <Link href={linkTo(addMonths(month, by))} aria-label={label} className="grid size-11 place-items-center">
      {icon}
    </Link>
  );
  return (
    <div className="flex items-center">
      {step(-1, "เดือนก่อนหน้า", <LeftIcon className="size-5" />)}
      <p className="min-w-32 text-center">{formatThaiMonthInFull(month)}</p>
      {step(1, "เดือนถัดไป", <RightIcon className="size-5" />)}
    </div>
  );
}
