import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { dayOf, forOwner } from "@/app/app/owner/for-owner";
import { QuotaForm, StatusForm } from "@/app/app/owner/owner-forms";
import { BackLink } from "@/components/back-link";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { formatThaiDate } from "@/lib/thai-date";
import { customersOf } from "@/service/owner";

export const metadata = { title: "ลูกค้า" };

type Props = PageProps<"/app/owner/customers/[id]">;

export default function CustomerPage({ params }: Props) {
  return (
    <Turn>
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">ลูกค้า</h1>
            <Loading />
          </>
        }
      >
        <CustomerDetails params={params} />
      </Suspense>
    </Turn>
  );
}

async function CustomerDetails({ params }: Pick<Props, "params">) {
  const { id } = await params;
  await connection();
  const customers = await forOwner(`/app/owner/customers/${encodeURIComponent(id)}`, customersOf);
  const customer = customers.find((other) => other.id === id);
  if (!customer) notFound();
  const { name, status, closesOn, used, quota, createdAt, lastEntryAt } = customer;
  const facts = [
    ["อ่านบิลเดือนนี้", `${used.toLocaleString("en")} จาก ${quota.toLocaleString("en")} ใบ`],
    ["สมัครเมื่อ", dayOf(createdAt)],
    ["จดล่าสุด", lastEntryAt ? dayOf(lastEntryAt) : "ยังไม่เคยจด"],
  ];
  return (
    <div className="max-w-xl">
      <BackLink href="/app/owner">เจ้าของระบบ</BackLink>
      <h1 className="mb-3 text-3xl leading-snug font-bold break-words">{name}</h1>
      {closesOn && (
        <Notice className="mb-4">ลูกค้าปิดบัญชีแล้ว ข้อมูลทั้งหมดจะถูกลบ {formatThaiDate(closesOn)}</Notice>
      )}
      <div className="space-y-6 slip">
        <dl className="space-y-2">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-quiet">{label}</dt>
              <dd className="text-right font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <QuotaForm id={id} now={String(quota)} />
        <StatusForm id={id} name={name} isSuspended={status === "suspended"} />
      </div>
    </div>
  );
}
