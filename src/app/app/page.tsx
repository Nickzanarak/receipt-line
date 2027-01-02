import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { EntryPaper, EntryRow } from "@/app/app/entries/entry-row";
import { filterLink, readFilter } from "@/app/app/entries/filters";
import { requireActor } from "@/auth/current";
import type { Direction } from "@/bill/check-bill";
import { Amount } from "@/components/amount";
import { RightIcon } from "@/components/icons";
import { MonthSteps } from "@/components/month-steps";
import { LiveClip } from "@/components/live-clip";
import { Paper } from "@/components/paper";
import { Loading } from "@/components/pen";
import { DEEPER, Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { dueSoon, monthsWithEntries, newestEntries } from "@/entries/list-entries";
import { type MonthTotals, monthTotals } from "@/entries/month";
import { type CategoryTotal, monthByCategory } from "@/entries/month-by-category";
import { formatBaht, type Satang } from "@/lib/money";
import { formatThaiMonthInFull, todayInBangkok } from "@/lib/thai-date";

export const metadata = { title: "ภาพรวม" };

const NEWEST = 6;
const MOST_DUE = 5;
const CARD = "slip min-w-0";
const inMonth = (month: string) => (month ? `/app?month=${month}` : "/app");

export default function OverviewPage({ searchParams }: PageProps<"/app">) {
  return (
    <Turn>
      <Suspense
        fallback={
          <>
            <h1 className="text-3xl leading-snug font-bold whitespace-nowrap sm:text-4xl">ภาพรวม</h1>
            <Loading className="mt-4" />
          </>
        }
      >
        <Overview searchParams={searchParams} />
      </Suspense>
    </Turn>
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
  const { months, totals, parts, newest, due } = await withScope(getDb(), { userId }, async (tx) => ({
    months: await monthsWithEntries(tx, businessId),
    totals: await monthTotals(tx, businessId, month),
    parts: await monthByCategory(tx, businessId, month),
    // They have nothing to do with a month from before.
    newest: month === thisMonth ? await newestEntries(tx, businessId, NEWEST) : [],
    due: month === thisMonth ? await dueSoon(tx, businessId, today, MOST_DUE) : [],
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
      <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-4">
        <h1 className="text-3xl leading-snug font-bold whitespace-nowrap sm:text-4xl">ภาพรวม</h1>
        <MonthSteps month={month} linkTo={inMonth} />
      </div>
      <div className="mt-2 grid items-start gap-x-14 gap-y-6 lg:grid-cols-[1fr_1.1fr]">
        <div className="grid min-w-0 gap-5">
          <Sums totals={totals} />
          <ToDo totals={totals} checkLink={filterLink(list, { status: "check" })} unpaidLink={filterLink(list, { status: "unpaid" })} />
          {due.length > 0 && (
            <section className={CARD}>
              <h2 className="text-xl font-bold">ใกล้ครบกำหนด</h2>
              <ul className="divide-y divide-line">
                {due.map((entry, i) => (
                  <EntryRow key={entry.id} entry={entry} back={`month=${entry.docDate.slice(0, 7)}`} place={i} />
                ))}
              </ul>
            </section>
          )}
          {isEmpty && (
            <div className={CARD}>
              <LiveClip pose="sleep" className="mb-2 h-28 w-[6.4rem]" />
              <p>เดือนนี้ยังไม่มีรายการ</p>
              <Link href={inMonth(months[0].month)} className="flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                ดู{formatThaiMonthInFull(months[0].month)}
              </Link>
            </div>
          )}
          <Categories title="จ่ายไปกับอะไร" {...partsOf("expense")} />
          <Categories title="ได้เงินจากอะไร" {...partsOf("income")} />
        </div>
        {newest.length > 0 && (
          <section className="min-w-0">
            <h2 className="mb-4 text-xl font-bold">เพิ่มล่าสุด</h2>
            <ul className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3">
              {newest.map((entry, i) => (
                <EntryPaper key={entry.id} entry={entry} back={`month=${entry.docDate.slice(0, 7)}`} place={i} />
              ))}
            </ul>
            <Link
              href={filterLink(list, {})}
              className="btn btn-line mt-7"
            >
              ดูรายการทั้งหมด
            </Link>
          </section>
        )}
      </div>
    </>
  );
}

function Sums({ totals: { income, expense, net } }: { totals: MonthTotals }) {
  const side = (label: string, amount: Satang, colour: string) => (
    <div className="min-w-0">
      <dt className="text-quiet">{label}</dt>
      <dd className={`text-xl font-bold break-all ${colour}`}>
        <Amount value={amount} />
      </dd>
    </div>
  );
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pb-1">
      <div className="col-span-2">
        <dt className="text-quiet">คงเหลือ (บาท)</dt>
        <dd className="text-[clamp(2.75rem,5vw,3.75rem)] leading-tight font-bold break-all">
          <Amount value={net} />
        </dd>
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
      <Link href={href} transitionTypes={DEEPER} className="group flex min-h-12 items-center justify-between gap-3 font-pen text-lg">
        {words}
        <RightIcon className="size-5 transition-[translate] duration-300 ease-settle group-hover:translate-x-1.5" />
      </Link>
    </li>
  );
  return (
    <div className="flex items-end gap-2">
      <LiveClip pose="check" className="h-24 w-22 shrink-0 animate-pop" />
      <ul className="circled min-w-0 flex-1 animate-pop px-5 py-1 text-check">
        {toCheck > 0 && line(checkLink, `ต้องตรวจ ${toCheck.toLocaleString("en")} รายการ`)}
        {unpaid > 0 && line(unpaidLink, `ยังไม่จ่าย ${unpaid.toLocaleString("en")} รายการ ยังไม่นับในยอด`)}
      </ul>
    </div>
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
      <h2 className="mb-2 text-xl font-bold">{title}</h2>
      <ul>
        {parts.map(({ categoryId, name, total }, i) => (
          <li key={categoryId}>
            <Link href={linkTo(categoryId)} prefetch={false} transitionTypes={DEEPER} className="group block min-h-11 py-2">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatBaht(total)}</span>
              </span>
              {/* The amount says the same in words. */}
              <span aria-hidden="true" className="mt-1.5 block h-2.5 bg-tray">
                <span
                  style={{ width: `${(total / all) * 100}%`, "--i": i }}
                  className={`block h-full min-w-1 origin-left animate-grow transition-colors group-hover:bg-check ${direction === "income" ? "bg-income" : "bg-ink"}`}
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
    <h1 className="text-3xl leading-snug font-bold whitespace-nowrap sm:text-4xl">ภาพรวม</h1>
    <div className="mt-3 grid max-w-3xl items-start gap-x-14 gap-y-6 sm:grid-cols-[1fr_15rem]">
      <div className={CARD}>
        <h2 className="text-xl font-bold">เริ่มจากบิลใบแรก</h2>
        <p className="mt-2">
          ส่งรูปบิลหรือสลิปในแชท LINE หรือพิมพ์ เช่น “กาแฟ 65” แล้วยอดของเดือนจะขึ้นที่หน้านี้
        </p>
        <Link
          href="/app/entries/new"
          className="btn btn-main mt-5"
        >
          เพิ่มรายการจากหน้านี้
        </Link>
      </div>
      <div className="relative mx-auto w-44 sm:w-full">
        <Paper of="stationery" alt="" className="w-full rotate-3 animate-drop" />
        <LiveClip pose="hello" style={{ "--after": "600ms" }} className="absolute -bottom-4 -left-16 h-40 w-36 animate-pop" />
      </div>
    </div>
  </>
);
