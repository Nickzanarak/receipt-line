import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { z } from "zod";
import { restoreHere, trashFromForm } from "@/app/app/entries/[id]/actions";
import { EntryForm } from "@/app/app/entries/[id]/entry-form";
import { formValues } from "@/app/app/entries/[id]/entry-values";
import { filterLink, readBack } from "@/app/app/entries/filters";
import { requireActor } from "@/auth/current";
import { LeftIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { gapOf } from "@/entries/apply-change";
import { categoriesOf } from "@/entries/categories";
import { type FullEntry, getFullEntry } from "@/entries/entry";
import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { formatThaiDate, todayInBangkok } from "@/lib/thai-date";

export const metadata = { title: "ดูและแก้รายการ" };

type Props = PageProps<"/app/entries/[id]">;

export default function EntryPage(props: Props) {
  return (
    <Suspense
      fallback={
        <>
          <h1 className="sr-only">ดูและแก้รายการ</h1>
          <p role="status">กำลังโหลด…</p>
        </>
      }
    >
      <Entry {...props} />
    </Suspense>
  );
}

async function Entry({ params, searchParams }: Props) {
  const { id } = await params;
  const { back: cameFrom } = await searchParams;
  const { userId, businessId } = await requireActor(`/app/entries/${encodeURIComponent(id)}`);
  await connection();
  const today = todayInBangkok();
  const { entry, categories } = await withScope(getDb(), { userId }, async (tx) => ({
    entry: z.uuid().safeParse(id).success ? await getFullEntry(tx, id) : null,
    categories: await categoriesOf(tx, businessId),
  }));
  if (!entry) {
    return (
      <Frame title="ไม่พบรายการนี้" list="/app/entries">
        <p className="max-w-md rounded-card bg-card px-5 py-6">รายการนี้อาจถูกลบถาวรไปแล้ว</p>
      </Frame>
    );
  }

  // Coming from the chat there is no list to go back to: then the month of the bill.
  const query = typeof cameFrom === "string" ? cameFrom : `month=${entry.docDate.slice(0, 7)}`;
  const list = filterLink(readBack(query, today), {});
  const back = list.split("?")[1];
  const { checks, others } = checksOf(entry);
  return (
    <Frame title={entry.vendorName ?? entry.description} list={list}>
      <div className={`grid items-start gap-4 ${entry.file ? "lg:grid-cols-[minmax(0,1fr)_26rem]" : "max-w-xl"}`}>
        {entry.file && <Bill id={id} isPdf={entry.file.mediaType === "application/pdf"} />}
        {entry.deletedAt ? (
          <Deleted entry={entry} />
        ) : (
          <div className="min-w-0 rounded-card bg-card px-4 py-5">
            {others.length > 0 && (
              <Notice className="mb-5">
                {others.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </Notice>
            )}
            <EntryForm
              id={id}
              seen={entry.updatedAt.getTime()}
              canConfirm={entry.status === "needs_review"}
              values={formValues(entry)}
              checks={checks}
              categories={categories.map(({ direction, name }) => ({ direction, name }))}
              thisYear={Number(today.slice(0, 4))}
              withTax={entry.hasTaxInvoice}
            />
            <form action={trashFromForm.bind(null, id, back)} className="mt-3">
              <button type="submit" className="min-h-11 w-full text-problem underline">
                ลบรายการนี้
              </button>
            </form>
          </div>
        )}
      </div>
    </Frame>
  );
}

const Frame = ({ title, list, children }: { title: string; list: string; children: ReactNode }) => (
  <>
    <Link href={list} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-brand">
      <LeftIcon className="size-5" />
      รายการ
    </Link>
    <h1 className="mb-3 text-2xl font-bold break-words">{title}</h1>
    {children}
  </>
);

/** The doubts, each at the field where it can be settled. */
function checksOf(entry: FullEntry) {
  const values = formValues(entry);
  const checks: Record<string, string> = {};
  const others: string[] = [];
  const gap = gapOf(entry);
  for (const doubt of entry.doubts) {
    const text =
      doubt.why === "sum_mismatch" && gap !== 0
        ? `บวกแล้วต่างจากยอดชำระ ${formatBaht(Math.abs(gap))} บาท`
        : doubtText(doubt, entry);
    const field = doubt.field === "currency" ? "total" : doubt.field;
    if (field in values || field === "docDate") checks[field] ??= text;
    else others.push(text);
  }
  return { checks, others };
}

function Bill({ id, isPdf }: { id: string; isPdf: boolean }) {
  const address = `/api/files/${id}`;
  if (isPdf) {
    return (
      <div className="min-w-0 lg:sticky lg:top-6">
        {/* The browser inside LINE cannot show a PDF in a page. */}
        <a
          href={address}
          target="_blank"
          className="flex min-h-12 items-center justify-center rounded-control bg-card font-semibold text-brand"
        >
          เปิด PDF
        </a>
        <iframe
          src={address}
          title="บิลที่เป็น PDF"
          loading="lazy"
          className="mt-3 hidden h-[80dvh] w-full rounded-card bg-card lg:block"
        />
      </div>
    );
  }
  return (
    <a
      href={address}
      target="_blank"
      aria-label="เปิดรูปบิลเต็มจอ"
      className="block min-w-0 overflow-hidden rounded-card bg-card p-2 lg:sticky lg:top-6"
    >
      {/* Only its owner may see it, at an address that ends: nothing for next/image to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={address}
        alt="รูปบิล"
        className="mx-auto h-[33dvh] w-full object-contain lg:h-auto lg:max-h-[85dvh]"
      />
    </a>
  );
}

function Deleted({ entry }: { entry: FullEntry }) {
  const facts = [
    ["ยอดชำระ", entry.total === null ? "ยังไม่มียอด" : `${formatBaht(entry.total)} บาท`],
    ["วันที่บนบิล", formatThaiDate(entry.docDate)],
    ["หมวด", entry.category],
    ["รายละเอียด", entry.description],
  ];
  return (
    <div className="min-w-0 rounded-card bg-card px-4 py-5">
      <p className="font-semibold">รายการนี้อยู่ในถังขยะ จึงไม่นับในยอดรวม</p>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-quiet">{name}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <form action={restoreHere.bind(null, entry.id)} className="mt-5">
        <button type="submit" className="min-h-12 w-full rounded-control bg-brand font-semibold text-white">
          กู้คืน
        </button>
      </form>
    </div>
  );
}
