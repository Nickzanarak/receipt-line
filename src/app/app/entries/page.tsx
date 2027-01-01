import Link from "next/link";
import { z } from "zod";
import { connection } from "next/server";
import { Suspense } from "react";
import { FilterForm } from "@/app/app/entries/filter-form";
import { filterLink, MOST, readFilter, STEP } from "@/app/app/entries/filters";
import { restoreFromList } from "@/app/app/entries/[id]/actions";
import { EntryRow } from "@/app/app/entries/entry-row";
import { requireActor } from "@/auth/current";
import { DownloadIcon, SearchIcon } from "@/components/icons";
import { MonthSteps } from "@/components/month-steps";
import { Notice } from "@/components/notice";
import { LiveClip } from "@/components/live-clip";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { type Category, categoriesOf } from "@/entries/categories";
import { getEntry } from "@/entries/entry";
import {
  type ListedEntry,
  type ListFilter,
  listEntries,
  monthsWithEntries,
  newElsewhere,
} from "@/entries/list-entries";
import { counts, monthTotals } from "@/entries/month";
import { formatBaht } from "@/lib/money";
import {
  formatThaiDate,
  formatThaiDay,
  formatThaiMonth,
  formatThaiMonthInFull,
  todayInBangkok,
} from "@/lib/thai-date";

export const metadata = { title: "รายการ" };

export default function EntriesPage({ searchParams }: PageProps<"/app/entries">) {
  return (
    <Turn>
      <Suspense
        fallback={
          <>
            <h1 className="text-3xl leading-snug font-bold whitespace-nowrap sm:text-4xl">รายการ</h1>
            <Loading className="mt-4" />
          </>
        }
      >
        <Entries searchParams={searchParams} />
      </Suspense>
    </Turn>
  );
}

async function Entries({ searchParams }: Pick<PageProps<"/app/entries">, "searchParams">) {
  const params = await searchParams;
  // What day it is must not be decided before somebody opens the page.
  await connection();
  const today = todayInBangkok();
  const filter = readFilter(params, today);
  const { userId, businessId } = await requireActor(filterLink(filter, {}));
  const { month } = filter;
  const back = filterLink(filter, {}).split("?")[1];
  const deletedId = z.uuid().safeParse(params.deleted).data;
  const addedId = z.uuid().safeParse(params.added).data;
  const isNarrow = Boolean(filter.words || filter.direction || filter.categoryId || filter.status);
  // Somebody who looks at an older month does not wonder where today's bill went.
  const mayMissSome = month === today.slice(0, 7) && !isNarrow;

  const { deleted, added, found, months, categories, totals, elsewhere } = await withScope(
    getDb(),
    { userId },
    async (tx) => ({
      deleted: deletedId ? await getEntry(tx, deletedId) : null,
      added: addedId ? await getEntry(tx, addedId) : null,
      found: await listEntries(tx, businessId, filter),
      months: await monthsWithEntries(tx, businessId),
      categories: await categoriesOf(tx, businessId),
      totals: month === "all" ? null : await monthTotals(tx, businessId, month),
      elsewhere: mayMissSome ? await newElsewhere(tx, businessId, month) : [],
    }),
  );

  return (
    <>
      <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-4">
        <h1 className="text-3xl leading-snug font-bold whitespace-nowrap sm:text-4xl">รายการ</h1>
        {month !== "all" && <MonthSteps month={month} linkTo={(other) => filterLink(filter, { month: other })} />}
      </div>
      {added && !added.deleted && (
        <p role="status" className="mt-2 flex items-center justify-between gap-3 border-y-[1.5px] border-brand py-1">
          <span className="min-w-0 animate-write font-pen text-lg break-words text-brand">บันทึก “{added.vendorName ?? added.description}” แล้ว</span>
          <Link href="/app/entries/new#typed" className="link flex min-h-11 shrink-0 items-center px-2 font-bold">
            เพิ่มอีก
          </Link>
        </p>
      )}
      {deleted?.deleted && (
        <Notice role="status" className="mt-2 flex items-center justify-between gap-3">
          <span className="min-w-0 break-words">ลบ “{deleted.vendorName ?? deleted.description}” แล้ว</span>
          <form action={restoreFromList.bind(null, deleted.id, back)} className="shrink-0">
            <button type="submit" className="min-h-11 px-2 font-bold underline">
              เลิกทำ
            </button>
          </form>
        </Notice>
      )}
      <div className="mt-2 grid gap-3">
        <Search filter={filter} months={months} categories={categories} />
        <Chips filter={filter} toCheck={totals?.toCheck} unpaid={totals?.unpaid} />
        {elsewhere.length > 0 && (
          <Notice>
            <p>เพิ่งเพิ่ม แต่วันที่บนบิลเป็นเดือนอื่น</p>
            <ul>
              {elsewhere.map((entry) => (
                <li key={entry.id}>
                  <Link
                    href={`/app/entries/${entry.id}`}
                    className="flex min-h-11 items-center justify-between gap-3 font-semibold"
                  >
                    <span className="min-w-0 truncate underline">
                      {entry.vendorName ?? entry.description}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {entry.total !== null && formatBaht(entry.total)} ({formatThaiDate(entry.docDate)})
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        )}
      </div>
      {found.count === 0 ? (
        <Nothing filter={filter} isNarrow={isNarrow} newest={months.at(0)} />
      ) : (
        <>
          <dl className="mt-5 flex flex-wrap gap-x-5 gap-y-1">
            <div className="basis-full sm:basis-auto">
              <dt className="sr-only">จำนวน</dt>
              <dd>{found.count.toLocaleString("en")} รายการ</dd>
            </div>
            <Sum label="เงินเข้า" value={formatBaht(found.income)} />
            <Sum label="เงินออก" value={formatBaht(found.expense)} />
          </dl>
          <Link
            href={`/app/entries/download?month=${month}`}
            className="group inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand"
          >
            <DownloadIcon className="size-5 transition-[translate] duration-300 ease-settle group-hover:translate-y-0.5" />
            <span className="link">โหลดเป็น Excel</span>
          </Link>
          <Days {...found} withYear={month === "all"} back={back} />
          <More filter={filter} count={found.count} />
        </>
      )}
    </>
  );
}

const FIELD = "min-h-12 w-full min-w-0 rounded-control border border-field bg-paper px-3 text-base transition-[border-color,box-shadow] duration-200 placeholder:text-quiet focus:border-brand focus:shadow-[inset_0_-3px_0_var(--color-brand)]";

function Search({
  filter,
  months,
  categories,
}: {
  filter: ListFilter;
  months: { month: string; count: number }[];
  categories: Category[];
}) {
  const { month, words, direction, categoryId, status } = filter;
  const listed = months.some((other) => other.month === month) || month === "all";
  const groups = (["expense", "income"] as const).filter((one) => !direction || one === direction);
  return (
    <FilterForm>
      {direction && <input type="hidden" name="in" value={direction} />}
      {status && <input type="hidden" name="status" value={status} />}
      <div className="relative col-span-2 lg:col-span-1">
        {/* The key brings the field back to what the address says. */}
        <input
          key={words}
          type="search"
          name="q"
          defaultValue={words}
          aria-label="ค้นหา"
          placeholder="ค้นหาร้าน รายละเอียด หรือยอดเงิน"
          enterKeyHint="search"
          maxLength={100}
          className={`${FIELD} pr-12`}
        />
        <button
          type="submit"
          aria-label="ค้นหา"
          className="absolute inset-y-0 right-0 grid w-12 place-items-center text-brand"
        >
          <SearchIcon className="size-5" />
        </button>
      </div>
      <select key={`month ${month}`} name="month" defaultValue={month} aria-label="เดือน" className={FIELD}>
        <option value="all">ทุกเดือน</option>
        {!listed && <option value={month}>{formatThaiMonth(month)}</option>}
        {months.map((one) => (
          <option key={one.month} value={one.month}>
            {formatThaiMonth(one.month)} ({one.count})
          </option>
        ))}
      </select>
      <select
        key={`category ${categoryId}`}
        name="cat"
        defaultValue={categoryId ?? ""}
        aria-label="หมวด"
        className={FIELD}
      >
        <option value="">ทุกหมวด</option>
        {groups.map((group) => (
          <optgroup key={group} label={group === "expense" ? "รายจ่าย" : "รายรับ"}>
            {categories
              .filter((category) => category.direction === group)
              .map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </FilterForm>
  );
}

function Chips({ filter, toCheck, unpaid }: { filter: ListFilter; toCheck?: number; unpaid?: number }) {
  const { status, direction } = filter;
  const withCount = (label: string, count?: number) => (count ? `${label} ${count}` : label);
  // Pressing one again takes it back.
  const chips = [
    { label: "ทั้งหมด", on: !status && !direction, change: { status: null, ...(direction ? { direction: null } : {}) } },
    { label: withCount("ต้องตรวจ", toCheck), on: status === "check", change: { status: status === "check" ? null : "check" } },
    { label: withCount("ยังไม่จ่าย", unpaid), on: status === "unpaid", change: { status: status === "unpaid" ? null : "unpaid" } },
    { label: "รายรับ", on: direction === "income", change: { direction: direction === "income" ? null : "income" } },
    { label: "รายจ่าย", on: direction === "expense", change: { direction: direction === "expense" ? null : "expense" } },
  ] satisfies { label: string; on: boolean; change: Partial<ListFilter> }[];
  return (
    <ul className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] lg:mx-0 lg:px-0">
      {chips.map(({ label, on, change }) => (
        <li key={label} className="shrink-0">
          <Link
            href={filterLink(filter, change)}
            aria-current={on ? "true" : undefined}
            className="flex min-h-11 items-center rounded-control border-[1.5px] border-line px-4 transition-[color,background-color,border-color,scale] duration-200 hover:border-ink active:scale-95 aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:font-semibold aria-[current=true]:text-paper"
          >
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const Sum = ({ label, value }: { label: string; value: string }) => (
  <div className="flex gap-1.5">
    <dt>{label}</dt>
    <dd className="font-semibold tabular-nums">{value}</dd>
  </div>
);

interface DaysProps {
  entries: ListedEntry[];
  count: number;
  withYear: boolean;
  back: string;
}

function Days({ entries, count, withYear, back }: DaysProps) {
  const days = Map.groupBy(entries, (entry) => entry.docDate);
  const last = entries.at(-1)?.docDate;
  return (
    <div className="mt-3 gap-10 lg:columns-2">
      {[...days].map(([date, ofDay]) => {
        // The rest of the last day may be on the next page.
        const isWhole = date !== last || entries.length === count;
        return (
          <section key={date} className="mb-6 break-inside-avoid">
            <h2 className="mb-1.5 flex justify-between gap-3 text-[0.9375rem] font-semibold text-quiet">
              <span>{formatThaiDay(date, { year: withYear })}</span>
              {isWhole && <span className="tabular-nums">{sumOfDay(ofDay)}</span>}
            </h2>
            <ul className="divide-y divide-line border-y-[1.5px] border-ink">
              {ofDay.map((entry) => (
                <EntryRow key={entry.id} entry={entry} back={back} place={entries.indexOf(entry)} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function sumOfDay(entries: ListedEntry[]): string | null {
  const counted = entries.filter(counts);
  if (counted.length === 0) return null;
  const sum = counted.reduce((all, { total, direction }) => all + (direction === "income" ? 1 : -1) * total!, 0);
  return `${sum > 0 ? "+" : ""}${formatBaht(sum).replace("-", "−")}`;
}

function More({ filter, count }: { filter: ListFilter; count: number }) {
  if (count <= filter.most) return null;
  if (filter.most >= MOST) {
    return (
      <p className="mt-1 text-center text-quiet">
        แสดง {MOST.toLocaleString("en")} รายการแรก เลือกเดือนหรือค้นหาเพื่อดูที่เหลือ
      </p>
    );
  }
  return (
    <Link
      href={filterLink(filter, { most: filter.most + STEP })}
      scroll={false}
      className="mx-auto btn btn-line mt-3 max-w-xs"
    >
      แสดงเพิ่ม
    </Link>
  );
}

const WAY_OUT = "flex min-h-11 items-center font-semibold text-brand underline underline-offset-4";

function Nothing({
  filter,
  isNarrow,
  newest,
}: {
  filter: ListFilter;
  isNarrow: boolean;
  newest?: { month: string; count: number };
}) {
  const cleared = { words: "", direction: null, categoryId: null, status: null };
  return (
    <div className="mt-4 slip">
      <LiveClip pose={isNarrow ? "lost" : newest ? "sleep" : "hello"} className="mb-3 h-32 w-29 animate-pop" />
      {isNarrow ? (
        <>
          <p>ไม่พบรายการที่ตรงกับที่เลือก</p>
          {filter.month !== "all" && (
            <Link href={filterLink(filter, { month: "all" })} className={WAY_OUT}>
              หาในทุกเดือน
            </Link>
          )}
          <Link href={filterLink(filter, cleared)} className={WAY_OUT}>
            ล้างตัวกรอง
          </Link>
        </>
      ) : newest ? (
        <>
          <p>เดือนนี้ยังไม่มีรายการ</p>
          <Link href={filterLink(filter, { month: newest.month })} className={WAY_OUT}>
            ดู{formatThaiMonthInFull(newest.month)} ({newest.count} รายการ)
          </Link>
        </>
      ) : (
        <>
          <p>ยังไม่มีรายการ ส่งรูปบิลหรือพิมพ์ เช่น “กาแฟ 65” ในแชท LINE แล้วรายการจะขึ้นที่นี่</p>
          <Link href="/app/entries/new" className={WAY_OUT}>
            เพิ่มรายการจากหน้านี้
          </Link>
        </>
      )}
    </div>
  );
}
