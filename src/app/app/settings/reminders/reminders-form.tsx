"use client";

import { useActionState, useState } from "react";
import { type FormState, valuesOf } from "@/app/(auth)/form-state";
import { saveReminders } from "@/app/app/settings/reminders/actions";
import { Choice } from "@/components/choice";
import { Problem, SubmitButton } from "@/components/form";
import { LogInAgain } from "@/components/log-in-again";
import { Stamp } from "@/components/pen";
import { reach } from "@/components/reach";
import { useUnsaved } from "@/components/use-unsaved";

const OPTIONS: [string, string][] = [
  ["on", "เปิด"],
  ["off", "ปิด"],
];

export function RemindersForm({ settings }: { settings: Record<string, string> }) {
  const [{ saved, tries }, setSaved] = useState({ saved: settings, tries: 0 });
  const [{ values, problem, login, done }, submit, pending] = useActionState(
    async (last: FormState, data: FormData) => {
      const next: FormState = await reach(saveReminders(last, data), { values: valuesOf(data), fields: {} });
      setSaved((before) => ({ saved: next.done ? next.values : before.saved, tries: before.tries + 1 }));
      return next;
    },
    { values: settings, fields: {} },
  );
  const { isUnsaved, onChange } = useUnsaved(String(tries), saved, tries > 0 && !done);
  return (
    <form action={submit} onChange={onChange}>
      {/* A sent form is reset, and made anew it shows what was chosen. */}
      <div key={tries} className="space-y-6">
        <Choice
          name="remindDue"
          label="เตือนบิลที่ยังไม่จ่าย"
          hint="ก่อนครบกำหนด 1 วัน และอีกครั้งถ้าเลยกำหนดแล้วยังไม่จ่าย"
          chosen={values.remindDue}
          options={OPTIONS}
        />
        <Choice
          name="monthSummary"
          label="สรุปปิดเดือน"
          hint="ทุกวันที่ 1 ส่งยอดของเดือนที่แล้ว เทียบกับเดือนก่อนหน้า และหมวดที่แพงกว่าปกติ"
          chosen={values.monthSummary}
          options={OPTIONS}
        />
      </div>
      <Problem>{problem}</Problem>
      {login && <LogInAgain />}
      <div className="mt-6">
        <SubmitButton pending={pending}>บันทึก</SubmitButton>
      </div>
      <p role="status" className={`mt-3 font-semibold ${isUnsaved ? "text-check" : "text-brand"}`}>
        {!pending && (isUnsaved ? <span className="font-pen text-lg">ยังไม่ได้บันทึก</span> : done && <Stamp>บันทึกแล้ว</Stamp>)}
      </p>
    </form>
  );
}
