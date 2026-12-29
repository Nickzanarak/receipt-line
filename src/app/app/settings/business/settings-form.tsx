"use client";

import { useActionState, useState } from "react";
import { type FormState, valuesOf } from "@/app/(auth)/form-state";
import { save } from "@/app/app/settings/business/actions";
import { BusinessFields } from "@/components/business-fields";
import { Problem, SubmitButton } from "@/components/form";
import { LogInAgain } from "@/components/log-in-again";
import { Stamp } from "@/components/pen";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";
import { useUnsaved } from "@/components/use-unsaved";

export function SettingsForm({ settings, businessTypes }: { settings: Record<string, string>; businessTypes: string[] }) {
  /** What was saved, as this page last heard, and how often it was sent. */
  const [{ saved, tries }, setSaved] = useState({ saved: settings, tries: 0 });
  const [{ values, fields, problem, login, done }, submit, pending] = useActionState(
    async (_: FormState, data: FormData) => {
      const next: FormState = await reach(save(_, data), { values: valuesOf(data), fields: {} });
      setSaved((last) => ({ saved: next.done ? next.values : last.saved, tries: last.tries + 1 }));
      return next;
    },
    { values: settings, fields: {} },
  );
  const form = useShowProblem(fields);
  const { isUnsaved, onChange } = useUnsaved(String(tries), saved, tries > 0 && !done);
  return (
    <form ref={form} action={submit} onChange={onChange} noValidate className="space-y-5">
      <input type="hidden" name="before" value={JSON.stringify(saved)} />
      <BusinessFields values={values} fields={fields} businessTypes={businessTypes} />
      <Problem>{problem}</Problem>
      {login && <LogInAgain />}
      <SubmitButton pending={pending}>บันทึก</SubmitButton>
      <p role="status" className={`font-semibold ${isUnsaved ? "text-check" : "text-brand"}`}>
        {!pending && (isUnsaved ? <span className="font-pen text-lg">ยังไม่ได้บันทึก</span> : done && <Stamp>บันทึกแล้ว</Stamp>)}
      </p>
    </form>
  );
}
