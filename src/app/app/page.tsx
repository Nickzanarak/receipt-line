import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { EntryRow } from "@/app/app/entries/entry-row";
import { filterLink, readFilter } from "@/app/app/entries/filters";
import { requireActor } from "@/auth/current";
import type { Direction } from "@/bill/check-bill";
import { RightIcon } from "@/components/icons";
import { MonthSteps } from "@/components/month-steps";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { monthsWithEntries, newestEntries } from "@/entries/list-entries";
import { type MonthTotals, monthTotals } from "@/entries/month";
import { type CategoryTotal, monthByCategory } from "@/entries/month-by-category";
import { formatBaht, type Satang } from "@/lib/money";
import { formatThaiMonthInFull, todayInBangkok } from "@/lib/thai-date";

export const metadata = { title: "ภาพรวม" };

const NEWEST = 5;
const CARD = "min-w-0 rounded-card bg-card px-4 py-5";
const inMonth = (month: string) => (month ? `/app?month=${month}` : "/app");

export default function OverviewPage({ searchParams }: PageProps<"/app">) {
  return (
    <>
      <Suspense
        fallback={
          <>
            <h1 className="text-2xl font-bold">ภาพรวม</h1>
            <p role="status" className="mt-4">
              กำลังโหลด…
            </p>
          </>
        }
      >
        <Overview searchParams={searchParams} />
      </Suspense>
      <form action="/api/auth/logout" method="post" className="mt-6 text-center">
        <button type="submit" className="min-h-11 px-4 text-quiet underline">
          ออกจากระบบ
        </button>
      </form>
    </>
  );
}

async function Overview({ searchParams }: Pick<PageProps<"/app">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const today = todayInBangkok();
  const thisMonth = today.slice(0, 7);
  // The same part of the address as in the list, which also knows "all".
  const chosen = readFilter({ month: params.month }, today);
  const month = chosen.month === "all" ? thisMonth : chosen.month;
  const { userId, businessId } = await requireActor(inMonth(month === thisMonth ? "" : month));
  const { months, totals, parts, newest } = await withScope(getDb(), { userId }, async (tx) => ({
    months: await monthsWithEntries(tx, businessId),
    totals: await monthTotals(tx, businessId, month),
    parts: await monthByCategory(tx, businessId, month),
    // They have nothing to do with a month from before.
    newest: month === thisMonth ? await newestEntries(tx, businessId, NEWEST) : [],
  }));
  if (months.length === 0) return <FirstSteps />;

  const list = { ...chosen, month };
  const partsOf = (direction: Direction) => ({
    direction,
    parts: parts.filter((part) => part.direction === direction),
    linkTo: (categoryId: string) => filterLink(list, { direction, categoryId }),
  });
  const isEmpty = !months.some((other) => other.month === month);
  return (
    <>
      <div className="flex items-center justify-between gap-4 lg:justify-start">
        <h1 className="text-2xl font-bold">ภาพรวม</h1>
        <MonthSteps month={month} linkTo={inMonth} />
      </div>
      <div className="mt-2 grid items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Sums totals={totals} />
          <ToDo totals={totals} checkLink={filterLink(list, { status: "check" })} unpaidLink={filterLink(list, { status: "unpaid" })} />
          {isEmpty && (
            <div className={CARD}>
              <p>เดือนนี้ยังไม่มีรายการ</p>
              <Link href={inMonth(months[0].month)} className="flex min-h-11 items-center font-semibold text-brand underline">
                ดู{formatThaiMonthInFull(months[0].month)}
              </Link>
            </div>
          )}
          <Categories title="จ่ายไปกับอะไร" {...partsOf("expense")} />
          <Categories title="ได้เงินจากอะไร" {...partsOf("income")} />
        </div>
        {newest.length > 0 && (
          <section className="min-w-0">
            <h2 className="mx-1.5 mb-1.5 text-lg font-bold">เพิ่มล่าสุด</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-card bg-card">
              {newest.map((entry) => (
                <EntryRow key={entry.id} entry={entry} back={`month=${entry.docDate.slice(0, 7)}`} />
              ))}
            </ul>
            <Link
              href={filterLink(list, {})}
              className="mt-2 flex min-h-12 items-center justify-center rounded-control font-semibold text-brand underline"
            >
              ดูรายการทั้งหมด
            </Link>
          </section>
        )}
      </div>
    </>
  );
}

const withSign = (amount: Satang) => formatBaht(amount).replace("-", "−");

function Sums({ totals: { income, expense, net } }: { totals: MonthTotals }) {
  const side = (label: string, amount: Satang, colour: string) => (
    <div className="min-w-0">
      <dt className="text-quiet">{label}</dt>
      <dd className={`text-lg font-bold break-all tabular-nums ${colour}`}>{formatBaht(amount)}</dd>
    </div>
  );
  return (
    <dl className={`${CARD} grid grid-cols-2 gap-x-4 gap-y-4`}>
      <div className="col-span-2">
        <dt className="text-quiet">คงเหลือ (บาท)</dt>
        <dd className="text-3xl font-bold break-all tabular-nums">{withSign(net)}</dd>
      </div>
      {side("เงินเข้า", income, "text-income")}
      {side("เงินออก", expense, "text-expense")}
    </dl>
  );
}

/** What waits for a person. Nothing at all when nothing does. */
function ToDo({ totals, checkLink, unpaidLink }: { totals: MonthTotals; checkLink: string; unpaidLink: string }) {
  const { toCheck, unpaid } = totals;
  if (toCheck + unpaid === 0) return null;
  const line = (href: string, words: ReactNode) => (
    <li>
      <Link href={href} className="flex min-h-12 items-center justify-between gap-3 font-semibold">
        {words}
        <RightIcon className="size-5" />
      </Link>
    </li>
  );
  return (
    <ul className="rounded-card rounded-bl-md bg-check-paper px-4 py-1 text-check">
      {toCheck > 0 && line(checkLink, `ต้องตรวจ ${toCheck.toLocaleString("en")} รายการ`)}
      {unpaid > 0 && line(unpaidLink, `ยังไม่จ่าย ${unpaid.toLocaleString("en")} รายการ ยังไม่นับในยอด`)}
    </ul>
  );
}

function Categories({
  title,
  direction,
  parts,
  linkTo,
}: {
  title: string;
  direction: Direction;
  parts: CategoryTotal[];
  linkTo: (categoryId: string) => string;
}) {
  if (parts.length === 0) return null;
  const all = parts.reduce((sum, { total }) => sum + total, 0);
  return (
    <section className={CARD}>
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      <ul>
        {parts.map(({ categoryId, name, total }) => (
          <li key={categoryId}>
            <Link href={linkTo(categoryId)} prefetch={false} className="block min-h-11 py-2">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatBaht(total)}</span>
              </span>
              {/* The amount says the same in words. */}
              <span aria-hidden="true" className="mt-1.5 block h-2 rounded-full bg-paper">
                <span
                  style={{ width: `${(total / all) * 100}%` }}
                  className={`block h-full min-w-1 rounded-full ${direction === "income" ? "bg-income" : "bg-brand"}`}
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FirstSteps = () => (
  <>
    <h1 className="text-2xl font-bold">ภาพรวม</h1>
    <div className={`${CARD} mt-3 max-w-md`}>
      <h2 className="text-lg font-bold">เริ่มจากบิลใบแรก</h2>
      <p className="mt-2">
        ส่งรูปบิลหรือสลิปในแชท LINE หรือพิมพ์ เช่น “กาแฟ 65” แล้วยอดของเดือนจะขึ้นที่หน้านี้
      </p>
      <Link
        href="/app/entries/new"
        className="mt-5 flex min-h-12 items-center justify-center rounded-control bg-brand px-4 font-semibold text-white"
      >
        เพิ่มรายการจากหน้านี้
      </Link>
    </div>
  </>
);
