import { connection } from "next/server";
import { Suspense } from "react";
import { DownloadForm } from "@/app/app/entries/download/download-form";
import { filterLink, readFilter } from "@/app/app/entries/filters";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import type { DateRange } from "@/entries/entry";
import { monthRange, RANGES } from "@/export/range";
import { formatThaiMonthInFull, todayInBangkok } from "@/lib/thai-date";

export const metadata = { title: "โหลดเป็น Excel" };

type Props = PageProps<"/app/entries/download">;

export default function DownloadPage({ searchParams }: Props) {
  return (
    <Turn>
      <div className="max-w-xl">
        <Suspense
          fallback={
            <>
              <h1 className="text-4xl leading-snug font-bold">โหลดเป็น Excel</h1>
              <Loading />
            </>
          }
        >
          <Download searchParams={searchParams} />
        </Suspense>
      </div>
    </Turn>
  );
}

async function Download({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  await requireActor("/app/entries/download");
  await connection();
  const today = todayInBangkok();
  const filter = readFilter(params, today);
  const [thisMonth, lastMonth] = [RANGES["this-month"](today), RANGES["last-month"](today)].map(({ from }) => from.slice(0, 7));
  const { month } = filter;
  // Whoever was looking at an older month wants that one.
  const range = month === lastMonth ? "last-month" : month === thisMonth || month === "all" ? "this-month" : "dates";
  const year = today.slice(0, 4);
  return (
    <>
      <BackLink href={filterLink(filter, {})}>รายการ</BackLink>
      <h1 className="text-4xl leading-snug font-bold">โหลดเป็น Excel</h1>
      <p className="mt-1 mb-3">ได้ไฟล์เดียว มีหน้ารวมและหน้าของแต่ละเดือน แยกรายรับกับรายจ่าย พร้อมลิงก์เปิดบิลแต่ละใบ</p>
      <div className="slip">
        <DownloadForm
          // The page stays alive when it is left, and with it the choice for the month before.
          key={month}
          ranges={[
            { value: "this-month", label: "เดือนนี้", hint: formatThaiMonthInFull(thisMonth) },
            { value: "last-month", label: "เดือนก่อน", hint: formatThaiMonthInFull(lastMonth) },
            { value: "this-year", label: "ปีนี้", hint: `มกราคมถึงธันวาคม ${Number(year) + 543}` },
            { value: "dates", label: "เลือกวันเอง", hint: "กำหนดวันเริ่มและวันสุดท้าย" },
          ]}
          values={{ range, ...fieldsOf(monthRange(month === "all" ? thisMonth : month)) }}
          thisYear={Number(year)}
        />
      </div>
    </>
  );
}

function fieldsOf(range: DateRange): Record<string, string> {
  return Object.fromEntries(
    Object.entries(range).flatMap(([end, date]) => {
      const [year, month, day] = date.split("-").map((part: string) => String(Number(part)));
      return [[`${end}Year`, year], [`${end}Month`, month], [`${end}Day`, day]];
    }),
  );
}
