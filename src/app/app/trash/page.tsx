import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { restoreHere } from "@/app/app/entries/[id]/actions";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { LiveClip } from "@/components/live-clip";
import { Loading, StruckOut } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { KEEP_DAYS } from "@/entries/allowance";
import { type TrashedEntry, trashOf } from "@/entries/purge";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";

export const metadata = { title: "ถังขยะ" };

type Props = PageProps<"/app/trash">;
/** How many at first, and how many more each time. */
const STEP = 200;

export default function TrashPage({ searchParams }: Props) {
  return (
    <Turn>
      <div className="max-w-2xl">
        <BackLink href="/app/settings">ตั้งค่า</BackLink>
        <h1 className="text-4xl leading-snug font-bold">ถังขยะ</h1>
        <p className="mt-1 mb-3">รายการที่ลบเก็บไว้ {KEEP_DAYS} วัน แล้วลบถาวรพร้อมรูปบิล ไม่นับในยอดรวม</p>
        <Suspense fallback={<Loading />}>
          <Trash searchParams={searchParams} />
        </Suspense>
      </div>
    </Turn>
  );
}

async function Trash({ searchParams }: Pick<Props, "searchParams">) {
  const most = Math.min(Math.max(Number((await searchParams).n) || 0, STEP), 10_000);
  const { userId, businessId } = await requireActor("/app/trash");
  await connection();
  const { entries, isAll } = await withScope(getDb(), { userId }, (tx) => trashOf(tx, businessId, Math.ceil(most)));
  if (entries.length === 0) return (
      <div className="slip flex items-end gap-5">
        <LiveClip pose="sleep" className="h-32 w-29 shrink-0 animate-pop" />
        <p className="pb-4">ไม่มีรายการในถังขยะ</p>
      </div>
    );
  return (
    <>
      <ul className="divide-y divide-line border-y-[1.5px] border-ink">
        {entries.map((entry) => (
          <Line key={entry.id} entry={entry} />
        ))}
      </ul>
      {!isAll && (
        <Link
          href={`/app/trash?n=${entries.length + STEP}`}
          scroll={false}
          className="mt-3 btn btn-line"
        >
          แสดงรายการที่ลบก่อนหน้านี้
        </Link>
      )}
    </>
  );
}

const Line = ({ entry }: { entry: TrashedEntry }) => {
  const { id, vendorName, description, total, direction, docDate, daysLeft } = entry;
  const amount = total === null ? "ไม่มียอด" : `${direction === "income" ? "+" : "−"}${formatBaht(total)}`;
  const title = vendorName ?? description;
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <Link href={`/app/entries/${id}`} prefetch={false} className="min-h-11 min-w-0 flex-1 py-1">
        <span className="block truncate font-semibold underline">{title}</span>
        <span className="block text-sm text-quiet tabular-nums">
          {total === null ? amount : <StruckOut after={350}>{amount}</StruckOut>} วันที่ {formatThaiDate(docDate)}
        </span>
        <span className="block text-sm text-quiet">ลบถาวรในอีก {daysLeft} วัน</span>
      </Link>
      <form action={restoreHere.bind(null, id)}>
        <button type="submit" aria-label={`กู้คืน ${title}`} className="link min-h-11 px-2 font-semibold">
          กู้คืน
        </button>
      </form>
    </li>
  );
};
