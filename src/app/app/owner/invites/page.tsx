import { connection } from "next/server";
import { Suspense } from "react";
import { dayOf, forOwner } from "@/app/app/owner/for-owner";
import { Code, ForgetForm, GiveCode } from "@/app/app/owner/owner-forms";
import { BackLink } from "@/components/back-link";
import { openInvites } from "@/service/owner";

export const metadata = { title: "รหัสเชิญ" };

export default function InvitesPage() {
  return (
    <Suspense
      fallback={
        <>
          <h1 className="sr-only">รหัสเชิญ</h1>
          <p role="status">กำลังโหลด…</p>
        </>
      }
    >
      <Invites />
    </Suspense>
  );
}

const CARD = "min-w-0 rounded-card bg-card px-4 py-5";

async function Invites() {
  await connection();
  const invites = await forOwner("/app/owner/invites", openInvites);
  const waiting = invites.filter(({ isWaiting }) => isWaiting);
  const others = invites.filter(({ isWaiting }) => !isWaiting);
  return (
    <>
      <BackLink href="/app/owner">เจ้าของระบบ</BackLink>
      <h1 className="mb-3 text-2xl font-bold">รหัสเชิญ</h1>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className={CARD}>
          <h2 className="text-lg font-bold">คนที่รอรหัส</h2>
          {waiting.length === 0 ? (
            <p className="mt-2">ตอนนี้ไม่มีใครรอ</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {waiting.map(({ id, code, name, contact, createdAt }) => (
                <li key={id} className="space-y-2 py-3">
                  <p className="break-words">
                    <span className="block font-semibold">{name}</span>
                    <span className="block text-quiet">
                      {contact} ขอไว้ {dayOf(createdAt)}
                    </span>
                  </p>
                  {code ? <Code id={id} code={code} /> : <GiveCode waitingId={id} name={name ?? undefined} />}
                  <ForgetForm id={id} name={name ?? "คนนี้"} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={CARD}>
          <h2 className="text-lg font-bold">รหัสสำหรับใครก็ได้</h2>
          <p className="mt-1 mb-3 text-quiet">หนึ่งรหัสสมัครได้หนึ่งครั้ง ใช้แล้วจะหายไปจากหน้านี้</p>
          <GiveCode />
          <ul className="mt-3 divide-y divide-line">
            {others.toReversed().map(({ id, code, createdAt }) => (
              <li key={id} className="py-3">
                <Code id={id} code={code!} />
                <p className="text-sm text-quiet">ออกเมื่อ {dayOf(createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
