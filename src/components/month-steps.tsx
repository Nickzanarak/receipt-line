import Link from "next/link";
import type { ReactNode } from "react";
import { LeftIcon, RightIcon } from "@/components/icons";
import { BACK, DEEPER } from "@/components/turn";
import { addMonths, formatThaiMonthInFull } from "@/lib/thai-date";

/** The month that is shown, "2026-12", between arrows to the ones beside it. */
export function MonthSteps({ month, linkTo }: { month: string; linkTo: (month: string) => string }) {
  const step = (by: number, label: string, icon: ReactNode) => (
    <Link href={linkTo(addMonths(month, by))} aria-label={label} transitionTypes={by < 0 ? BACK : DEEPER} className="grid size-11 place-items-center transition-[translate] hover:text-brand active:scale-90">
      {icon}
    </Link>
  );
  return (
    <div className="-mr-3 flex items-center">
      {step(-1, "เดือนก่อนหน้า", <LeftIcon className="size-5" />)}
      <p className="min-w-30 text-center font-semibold whitespace-nowrap">{formatThaiMonthInFull(month)}</p>
      {step(1, "เดือนถัดไป", <RightIcon className="size-5" />)}
    </div>
  );
}
