import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { restoreHere } from "@/app/app/entries/[id]/actions";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { KEEP_DAYS } from "@/entries/entry";
import { type TrashedEntry, trashOf } from "@/entries/purge";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";

export const metadata = { title: "ถังขยะ" };

export default function TrashPage() {
  return (
    <div className="max-w-2xl">
      <BackLink href="/app/settings">ตั้งค่า</BackLink>
      <h1 className="text-2xl font-bold">ถังขยะ</h1>
      <p className="mt-1 mb-3">รายการที่ลบเก็บไว้ {KEEP_DAYS} วัน แล้วลบถาวรพร้อมรูปบิล ไม่นับในยอดรวม</p>
      <Suspense fallback={<p role="status">กำลังโหลด…</p>}>
        <Trash />
      </Suspense>
    </div>
  );
}

async function Trash() {
  const { userId, businessId } = await requireActor("/app/trash");
  await connection();
  const entries = await withScope(getDb(), { userId }, (tx) => trashOf(tx, businessId));
  if (entries.length === 0) return <p className="rounded-card bg-card px-5 py-6">ไม่มีรายการในถังขยะ</p>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-card bg-card">
      {entries.map((entry) => (
        <Line key={entry.id} entry={entry} />
      ))}
    </ul>
  );
}

const Line = ({ entry }: { entry: TrashedEntry }) => {
  const { id, vendorName, description, total, direction, docDate, daysLeft } = entry;
  const amount = total === null ? "ไม่มียอด" : `${direction === "income" ? "+" : "−"}${formatBaht(total)}`;
  const title = vendorName ?? description;
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-2">
      <Link href={`/app/entries/${id}`} prefetch={false} className="min-h-11 min-w-0 flex-1 py-1">
        <span className="block truncate font-semibold underline">{title}</span>
        <span className="block text-sm text-quiet tabular-nums">
          {amount} วันที่ {formatThaiDate(docDate)}
        </span>
        <span className="block text-sm text-quiet">ลบถาวรในอีก {daysLeft} วัน</span>
      </Link>
      <form action={restoreHere.bind(null, id)}>
        <button type="submit" aria-label={`กู้คืน ${title}`} className="min-h-11 px-2 font-semibold text-brand underline">
          กู้คืน
        </button>
      </form>
    </li>
  );
};
