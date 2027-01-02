import { randomUUID } from "node:crypto";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { limitText } from "@/app/api/uploads/answers";
import { blankValues } from "@/app/app/entries/[id]/entry-values";
import { TypedForm } from "@/app/app/entries/new/typed-form";
import { Upload } from "@/app/app/entries/new/upload";
import { mayAdd } from "@/auth/actor";
import { requireActor } from "@/auth/current";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { MAX_FILE_MB } from "@/entries/allowance";
import { categoriesOf } from "@/entries/categories";
import { billLimits, isNearQuota } from "@/entries/limits";
import { todayInBangkok } from "@/lib/thai-date";

export const metadata = { title: "เพิ่มรายการ" };

export default function NewEntryPage() {
  return (
    <Turn>
      <h1 className="mb-3 text-4xl leading-snug font-bold">เพิ่มรายการ</h1>
      <Suspense fallback={<Loading />}>
        <NewEntry />
      </Suspense>
    </Turn>
  );
}

async function NewEntry() {
  const actor = await requireActor("/app/entries/new");
  const { userId, businessId } = actor;
  await connection();
  // The frame of the page says why.
  if (!mayAdd(actor)) return null;
  const today = todayInBangkok();
  const { limits, categories } = await withScope(getDb(), { userId }, async (tx) => ({
    limits: await billLimits(tx, businessId),
    categories: await categoriesOf(tx, businessId),
  }));
  const card = "slip min-w-0";
  return (
    <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-2">
      <section className={card}>
        <h2 className="text-xl font-bold">ส่งบิลหรือสลิป</h2>
        <p className="mt-1 mb-4 text-quiet">
          รูปหรือ PDF ครั้งละไม่เกิน 10 ไฟล์ ไฟล์ละไม่เกิน {MAX_FILE_MB} MB แล้วระบบอ่านและจดให้ เดือนนี้อ่านได้อีก{" "}
          {Math.max(0, limits.quota - limits.used).toLocaleString("en")} ใบ
        </p>
        {limits.reached ? (
          <Notice className="mb-4">{limitText(limits)}</Notice>
        ) : (
          isNearQuota(limits) && (
            <Notice className="mb-4">
              ใกล้ครบแล้ว เดือนนี้อ่านไป {limits.used.toLocaleString("en")} จาก {limits.quota.toLocaleString("en")} ใบ พิมพ์เองไม่นับ
            </Notice>
          )
        )}
        <Upload />
      </section>
      <section id="typed" className={`${card} scroll-mt-4`}>
        <h2 className="text-xl font-bold">พิมพ์เอง</h2>
        <p className="mt-1 mb-4 text-quiet">
          จ่ายทุกเดือนเหมือนเดิม{" "}
          <Link href="/app/settings/monthly" className="link font-semibold">
            ตั้งเป็นรายการประจำ
          </Link>{" "}
          ครั้งเดียวพอ
        </p>
        <TypedForm
          formId={randomUUID()}
          values={blankValues(today)}
          categories={categories.map(({ direction, name }) => ({ direction, name }))}
          thisYear={Number(today.slice(0, 4))}
        />
      </section>
    </div>
  );
}
