"use client";

import { useActionState, useId, useState } from "react";
import { forget, giveCode, type OwnerState, saveBudget, saveQuota, setStatus, takeBackCode } from "@/app/app/owner/actions";
import { BOX, Problem } from "@/components/form";
import { reach } from "@/components/reach";

const START: OwnerState = { tries: 0 };
const MAIN = "min-h-12 shrink-0 rounded-control bg-brand px-4 font-semibold text-white disabled:opacity-60";
const QUIET = "min-h-11 px-2 font-semibold text-brand underline disabled:opacity-60";
const RED = "min-h-12 rounded-control bg-problem px-4 font-semibold text-white disabled:opacity-60";

type Send = (last: OwnerState, data: FormData) => Promise<OwnerState>;
const useSend = (send: Send) =>
  useActionState((last: OwnerState, data: FormData) => {
    const value = data.get("value");
    return reach<OwnerState>(send(last, data), { tries: last.tries + 1, value: typeof value === "string" ? value : undefined });
  }, START);

export const BudgetForm = ({ now }: { now: string }) => (
  <NumberForm label="เพดานต่อวัน (ดอลลาร์)" hint="ใส่ 0 เพื่อหยุดใช้ AI ทั้งระบบ" now={now} send={saveBudget} />
);
export const QuotaForm = ({ id, now }: { id: string; now: string }) => (
  <NumberForm label="โควตาต่อเดือน (ใบ)" hint="มีผลทันที รวมเดือนนี้ด้วย" now={now} send={saveQuota.bind(null, id)} />
);

function NumberForm({ label, hint, now, send }: { label: string; hint: string; now: string; send: Send }) {
  const [{ tries, value, problem, done }, submit, pending] = useSend(send);
  const id = useId();
  return (
    <form action={submit} noValidate>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <p id={`${id}-hint`} className="text-sm text-quiet">
        {hint}
      </p>
      <div className="flex items-end gap-2">
        <input
          key={`${tries} ${now}`}
          id={id}
          name="value"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={problem ? value : now}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-hint ${id}-problem`}
          className={BOX}
        />
        <button type="submit" disabled={pending} className={MAIN}>
          บันทึก
        </button>
      </div>
      <Problem id={`${id}-problem`}>{problem}</Problem>
      <p role="status" className="font-semibold text-brand">
        {!pending && done && "บันทึกแล้ว"}
      </p>
    </form>
  );
}

/** Suspends a customer after a second look, or lets them in again. */
export function StatusForm({ id, name, isSuspended }: { id: string; name: string; isSuspended: boolean }) {
  const [isAsking, setAsking] = useState(false);
  const [{ problem }, submit, pending] = useSend(async (last) => {
    const next = await setStatus(id, isSuspended ? "active" : "suspended", last);
    if (next.done) setAsking(false);
    return next;
  });
  if (!isSuspended && !isAsking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="min-h-11 text-problem underline">
        ระงับบัญชีนี้
      </button>
    );
  }
  return (
    <form action={submit}>
      <p>
        {isSuspended
          ? "บัญชีนี้ถูกระงับอยู่ ลูกค้าเปิดดูและดาวน์โหลดข้อมูลได้ แต่เพิ่มรายการไม่ได้"
          : `ระงับ “${name}” ใช่ไหม ลูกค้าจะเพิ่มรายการไม่ได้ทันที แต่ยังเปิดดูและดาวน์โหลดข้อมูลได้`}
      </p>
      <Problem>{problem}</Problem>
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={pending} className={isSuspended ? MAIN : RED}>
          {isSuspended ? "เลิกระงับ" : "ระงับบัญชี"}
        </button>
        {!isSuspended && (
          <button type="button" onClick={() => setAsking(false)} className={QUIET}>
            ไม่ระงับ
          </button>
        )}
      </div>
    </form>
  );
}

/** For this person on the waiting list, or for anybody. */
export function GiveCode({ waitingId, name }: { waitingId?: string; name?: string }) {
  const [{ problem }, submit, pending] = useSend((last) => giveCode(waitingId ?? null, last));
  return (
    <form action={submit}>
      <button type="submit" disabled={pending} aria-label={name && `ออกรหัสให้ ${name}`} className={MAIN}>
        {waitingId ? "ออกรหัสให้" : "ออกรหัสใหม่"}
      </button>
      <Problem>{problem}</Problem>
    </form>
  );
}

/** A code, ready to be sent to somebody. */
export function Code({ id, code }: { id: string; code: string }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const [{ problem }, submit, pending] = useSend((last) => takeBackCode(id, last));
  const copy = () =>
    navigator.clipboard
      .writeText(`รหัสเชิญใช้งาน: ${code}\nสมัครที่ ${location.origin}/login`)
      .then(() => setCopied("yes"), () => setCopied("failed"));
  return (
    <form action={submit}>
      <p className="text-xl font-bold tracking-wide tabular-nums select-all">{code}</p>
      <div className="-ml-2 flex flex-wrap gap-x-3">
        <button type="button" onClick={copy} className={QUIET}>
          คัดลอกคำเชิญ
        </button>
        <button type="submit" disabled={pending} aria-label={`ยกเลิกรหัส ${code}`} className="min-h-11 px-2 text-problem underline disabled:opacity-60">
          ยกเลิกรหัส
        </button>
      </div>
      <p role="status" className="text-sm text-quiet">
        {copied === "yes" && "คัดลอกแล้ว วางส่งในแชทได้เลย"}
        {copied === "failed" && "คัดลอกไม่ได้ กดค้างที่รหัสเพื่อคัดลอกเอง"}
      </p>
      <Problem>{problem}</Problem>
    </form>
  );
}

/** Somebody on the waiting list may ask us to forget them. Asks once more, because it cannot be undone. */
export function ForgetForm({ id, name }: { id: string; name: string }) {
  const [isAsking, setAsking] = useState(false);
  const [{ problem }, submit, pending] = useSend((last) => forget(id, last));
  if (!isAsking) {
    return (
      <button type="button" onClick={() => setAsking(true)} aria-label={`ลบ ${name} ออกจากคิว`} className="min-h-11 text-problem underline">
        ลบออกจากคิว
      </button>
    );
  }
  return (
    <form action={submit}>
      <p>ลบชื่อและช่องทางติดต่อของ “{name}” ใช่ไหม กู้คืนไม่ได้</p>
      <Problem>{problem}</Problem>
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={pending} className={RED}>
          ลบ
        </button>
        <button type="button" onClick={() => setAsking(false)} className={QUIET}>
          ไม่ลบ
        </button>
      </div>
    </form>
  );
}
