import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { AddMonthly, MonthlyLine } from "@/app/app/settings/monthly/monthly-forms";
import { BLANK, monthlyValues } from "@/app/app/settings/monthly/monthly-values";
import { requireActor } from "@/auth/current";
import { everyMonth } from "@/chat/texts";
import { BackLink } from "@/components/back-link";
import { LiveClip } from "@/components/live-clip";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { categoriesOf } from "@/entries/categories";
import { DAYS_AHEAD, type Monthly, monthlyOf } from "@/entries/monthly";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";

export const metadata = { title: "รายการประจำ" };

export default function MonthlyPage() {
  return (
    <Turn>
      <BackLink href="/app/settings">ตั้งค่า</BackLink>
      <h1 className="mb-3 text-4xl leading-snug font-bold">รายการประจำ</h1>
      <p className="mb-5 max-w-2xl">
        ตั้งครั้งเดียว ระบบจดให้ทุกเดือนล่วงหน้า {DAYS_AHEAD} วัน เป็นรายการที่ยังไม่จ่าย พอจ่ายแล้วกด “จ่ายแล้ว” จึงจะนับในยอด
      </p>
      <Suspense fallback={<Loading />}>
        <All />
      </Suspense>
    </Turn>
  );
}

async function All() {
  const { userId, businessId } = await requireActor("/app/settings/monthly");
  const { all, categories } = await withScope(getDb(), { userId }, async (tx) => ({
    all: await monthlyOf(tx, businessId),
    categories: (await categoriesOf(tx, businessId)).map(({ direction, name }) => ({ direction, name })),
  }));
  return (
    <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-2">
      <section className="slip min-w-0">
        <h2 className="text-xl font-bold">ที่ตั้งไว้</h2>
        {all.length === 0 ? (
          <div className="mt-3">
            <LiveClip pose="sleep" className="mb-2 h-28 w-[6.4rem]" />
            <p>ยังไม่มีรายการประจำ ตั้งที่หน้านี้ หรือพิมพ์ในแชทว่า “ค่าเช่า 8000 ทุกวันที่ 5”</p>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {all.map((monthly) => (
              <li key={monthly.id}>
                <MonthlyLine id={monthly.id} name={monthly.description} values={monthlyValues(monthly)} paused={monthly.paused} categories={categories}>
                  <Line {...monthly} />
                </MonthlyLine>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="slip min-w-0">
        <h2 className="mb-4 text-xl font-bold">ตั้งเพิ่ม</h2>
        <AddMonthly formId={randomUUID()} blank={BLANK} categories={categories} />
      </section>
    </div>
  );
}

const Line = ({ direction, description, total, day, nextDate, paused }: Monthly) => (
  <>
    <span className="flex justify-between gap-3 font-semibold">
      <span className="min-w-0 break-words">{description}</span>
      <span className={`shrink-0 tabular-nums ${paused ? "text-quiet" : direction === "income" ? "text-income" : "text-expense"}`}>{formatBaht(total)}</span>
    </span>
    <span className={`block text-sm ${paused ? "font-semibold text-check" : "text-quiet"}`}>
      {everyMonth(day)} {paused ? "หยุดชั่วคราว" : `ครั้งต่อไป ${formatThaiDate(nextDate)}`}
    </span>
  </>
);
