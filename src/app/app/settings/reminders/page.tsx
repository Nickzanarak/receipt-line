import { Suspense } from "react";
import { reminderSettingsOf } from "@/accounts/settings";
import { RemindersForm } from "@/app/app/settings/reminders/reminders-form";
import { requireActor } from "@/auth/current";
import { BackLink } from "@/components/back-link";
import { Loading } from "@/components/pen";
import { Turn } from "@/components/turn";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";

export const metadata = { title: "การเตือน" };

export default function RemindersPage() {
  return (
    <Turn>
      <div className="max-w-xl">
        <BackLink href="/app/settings">ตั้งค่า</BackLink>
        <h1 className="mb-3 text-4xl leading-snug font-bold">การเตือน</h1>
        <p className="mb-4">บอทเขียนหาคุณใน LINE ราว 8 โมงเช้า ไม่เกินวันละครั้ง และเฉพาะวันที่มีเรื่องต้องบอก</p>
        <Suspense fallback={<Loading />}>
          <Reminders />
        </Suspense>
      </div>
    </Turn>
  );
}

async function Reminders() {
  const actor = await requireActor("/app/settings/reminders");
  const { remindDue, monthSummary } = await withScope(getDb(), { userId: actor.userId }, (tx) => reminderSettingsOf(tx, actor));
  const word = (isOn: boolean) => (isOn ? "on" : "off");
  return (
    <div className="slip">
      <RemindersForm settings={{ remindDue: word(remindDue), monthSummary: word(monthSummary) }} />
    </div>
  );
}
