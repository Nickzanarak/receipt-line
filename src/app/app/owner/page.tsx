import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { dayOf, forOwner, inDollars, timeOf } from "@/app/app/owner/for-owner";
import { BudgetForm } from "@/app/app/owner/owner-forms";
import { BackLink } from "@/components/back-link";
import { RightIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { Loading } from "@/components/pen";
import { DEEPER, Turn } from "@/components/turn";
import { AI_UNAVAILABLE } from "@/entries/ai-usage";
import { formatThaiDate, formatThaiMonthInFull, todayInBangkok } from "@/lib/thai-date";
import {
  type AiCost,
  aiCosts,
  type Backup,
  budgetOf,
  type Customer,
  customersOf,
  isLate,
  lastBackup,
  MOST_STUCK,
  openInvites,
  type StuckWork,
  stuckWork,
} from "@/service/owner";

export const metadata = { title: "เจ้าของระบบ" };

const CARD = "slip min-w-0";
const count = (n: number) => n.toLocaleString("en");

export default function OwnerPage() {
  return (
    <Turn>
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">ตั้งค่า</h1>
            <Loading />
          </>
        }
      >
        <Owner />
      </Suspense>
    </Turn>
  );
}

async function Owner() {
  await connection();
  const { customers, costs, stuck, invites, today, backup } = await forOwner("/app/owner", async (tx) => ({
    customers: await customersOf(tx),
    costs: await aiCosts(tx),
    stuck: await stuckWork(tx),
    invites: await openInvites(tx),
    today: (await budgetOf(tx))!,
    backup: (await lastBackup(tx))!,
  }));
  const waiting = invites.filter(({ code }) => !code).length;
  return (
    <>
      <BackLink href="/app/settings">ตั้งค่า</BackLink>
      <h1 className="mb-3 text-4xl leading-snug font-bold">เจ้าของระบบ</h1>
      <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <Today {...today} />
          <Link href="/app/owner/invites" transitionTypes={DEEPER} className={`${CARD} flex items-center justify-between gap-3`}>
            <span>
              <span className="block text-lg font-bold">รหัสเชิญ</span>
              <span className="block text-quiet">
                รอรหัสอยู่ {count(waiting)} คน รหัสที่ยังไม่ถูกใช้ {count(invites.length - waiting)} รหัส
              </span>
            </span>
            <RightIcon className="size-5 shrink-0" />
          </Link>
          <Stuck work={stuck} unread={unavailable(costs, todayInBangkok())} />
          <LastBackup backup={backup} />
        </div>
        <div className="grid min-w-0 gap-4">
          <Customers customers={customers} />
          <Costs costs={costs} />
        </div>
      </div>
    </>
  );
}

/** How often the AI did not answer on this day. */
const unavailable = (costs: AiCost[], on: string) =>
  costs.filter(({ day, outcome }) => day === on && outcome === AI_UNAVAILABLE).reduce((sum, { calls }) => sum + calls, 0);

function Today({ spent, budget }: { spent: number; budget: number }) {
  const part = budget > 0 ? Math.min(1, spent / budget) : 1;
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">ค่า AI วันนี้</h2>
      <p className="mt-1">
        <span className="text-3xl font-bold tabular-nums">{inDollars(spent)}</span>{" "}
        <span className="text-quiet">จากเพดาน {budget > 0 ? inDollars(budget) : "$0.00"}</span>
      </p>
      <span aria-hidden="true" className="mt-2 mb-4 block h-2.5 bg-tray">
        <span
          style={{ width: `${part * 100}%` }}
          className={`block h-full min-w-1 origin-left animate-grow ${part >= 0.8 ? "bg-problem" : "bg-ink"}`}
        />
      </span>
      {part >= 0.8 && (
        <Notice className="mb-4">
          {budget === 0
            ? "ตั้งเพดานเป็น 0 ไว้ ระบบจึงไม่อ่านบิลของลูกค้าทุกรายจนกว่าคุณจะเพิ่มเพดาน ลูกค้ายังพิมพ์จดได้"
            : part >= 1
            ? "ถึงเพดานแล้ว ระบบหยุดอ่านบิลของลูกค้าทุกรายถึงเที่ยงคืน ลูกค้ายังพิมพ์จดได้ ถ้าเพิ่มเพดาน ระบบจะอ่านบิลที่ส่งมาหลังจากนั้น ส่วนบิลที่ไม่ได้อ่านไปแล้ว ลูกค้าต้องส่งใหม่"
            : "ใกล้ถึงเพดานแล้ว ถ้าถึง ระบบจะหยุดอ่านบิลของลูกค้าทุกรายถึงเที่ยงคืน"}
        </Notice>
      )}
      <BudgetForm now={budget.toFixed(2)} />
    </section>
  );
}

function Customers({ customers }: { customers: Customer[] }) {
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">ลูกค้า {count(customers.length)} ราย</h2>
      <ul className="mt-1 divide-y divide-line">
        {customers.map(({ id, name, status, closesOn, used, quota, lastEntryAt }) => (
          <li key={id}>
            <Link href={`/app/owner/customers/${id}`} transitionTypes={DEEPER} className="flex min-h-14 items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block font-semibold break-words">{name}</span>
                <span className="block text-sm text-quiet">
                  เดือนนี้ {count(used)}/{count(quota)} ใบ {lastEntryAt ? `จดล่าสุด ${dayOf(lastEntryAt)}` : "ยังไม่เคยจด"}
                </span>
                {status === "suspended" && <span className="block text-sm font-semibold text-problem">ระงับอยู่</span>}
                {closesOn && <span className="block text-sm font-semibold text-problem">จะถูกลบ {formatThaiDate(closesOn)}</span>}
              </span>
              <RightIcon className="size-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LastBackup({ backup }: { backup: Backup }) {
  const { at, problems } = backup;
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">สำรองข้อมูล</h2>
      <p className="mt-1">{at ? `ครั้งล่าสุด ${timeOf(at)}` : "ยังไม่เคยสำรอง"}</p>
      {isLate(backup) && (
        <Notice className="mt-3">
          {at ? "ไม่ได้สำรองเกิน 2 วันแล้ว" : "ยังไม่ได้ตั้งที่เก็บสำรอง"} ถ้าฐานข้อมูลเสียตอนนี้ รายการและรูปบิลที่ยังไม่ได้สำรองจะหาย
        </Notice>
      )}
      {problems > 0 && <Notice className="mt-3">มี {count(problems)} ไฟล์ที่คัดลอกไม่ได้ ดูสาเหตุในรายงานของงานสำรองข้อมูลบน GitHub</Notice>}
    </section>
  );
}

const KINDS: Record<string, string> = {
  image: "รูปบิล",
  file: "ไฟล์บิล",
  text: "ข้อความ",
  button: "การแตะปุ่ม",
};

function Stuck({ work, unread }: { work: StuckWork[]; unread: number }) {
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">งานที่ล้มหรือค้าง</h2>
      <p className="text-sm text-quiet">จากแชท ใน 30 วันนี้ งานที่ล้ม ระบบบอกลูกค้าให้ส่งใหม่</p>
      {unread > 0 && (
        <Notice className="mt-3">
          วันนี้เรียก AI อ่านบิลไม่สำเร็จ {count(unread)} ครั้ง บิลที่อ่านไม่ได้จนครบ 3 ครั้งถูกเก็บไว้แบบยังไม่มียอด
          ถ้าตัวเลขเพิ่มเรื่อยๆ ให้ตรวจยอดเงินและคีย์ที่ OpenAI
        </Notice>
      )}
      {work.length === MOST_STUCK && <p className="mt-3 text-problem">แสดงแค่ {MOST_STUCK} งานล่าสุด อาจมีมากกว่านี้</p>}
      {work.length === 0 ? (
        <p className="mt-3">ไม่มีข้อความค้าง</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {work.map(({ id, businessName, kind, failed, error, attempts, createdAt }) => (
            <li key={id} className="py-3">
              <p className="font-semibold break-words">
                {(kind && KINDS[kind]) ?? "งานอื่น"}ของ{businessName ? ` ${businessName}` : "คนที่ยังไม่สมัคร"}
              </p>
              <p className="text-sm break-words text-quiet">
                {failed ? "ล้ม" : "ยังค้างอยู่"} ลองแล้ว {attempts} ครั้ง ส่งมา {timeOf(createdAt)}
                {error && ` สาเหตุ: ${error}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Costs({ costs }: { costs: AiCost[] }) {
  const total = costs.reduce((sum, { costUsd }) => sum + costUsd, 0);
  const read = costs.filter(({ outcome }) => outcome === "saved").reduce((sum, { calls }) => sum + calls, 0);
  const days = new Map<string, { calls: number; costUsd: number }>();
  for (const { day, calls, costUsd } of costs) {
    const sum = days.get(day) ?? { calls: 0, costUsd: 0 };
    days.set(day, { calls: sum.calls + calls, costUsd: sum.costUsd + costUsd });
  }
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">ค่า AI เดือน{formatThaiMonthInFull(todayInBangkok().slice(0, 7))}</h2>
      <p className="mt-1 text-3xl font-bold tabular-nums">{inDollars(total)}</p>
      <p className="text-quiet">
        อ่านบิลสำเร็จ {count(read)} ใบ
        {read > 0 && ` คิดเป็น ${inDollars((total / read) * 100)} ต่อ 100 ใบ`}
      </p>
      {days.size > 0 && (
        <table className="mt-3 w-full text-left tabular-nums">
          <thead className="text-sm text-quiet">
            <tr>
              <th className="font-normal">วันที่</th>
              <th className="text-right font-normal">ใช้ AI (ครั้ง)</th>
              <th className="text-right font-normal">ค่าใช้จ่าย</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...days].reverse().map(([day, { calls, costUsd }]) => (
              <tr key={day}>
                <td className="py-1.5">{formatThaiDate(day)}</td>
                <td className="py-1.5 text-right">{count(calls)}</td>
                <td className="py-1.5 text-right">{inDollars(costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
