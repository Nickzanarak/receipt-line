"use client";

import { useActionState } from "react";
import { save } from "@/app/app/settings/business/actions";
import { BusinessFields } from "@/components/business-fields";
import { Problem, SubmitButton } from "@/components/form";
import { useShowProblem } from "@/components/use-show-problem";

export function SettingsForm({ settings, businessTypes }: { settings: Record<string, string>; businessTypes: string[] }) {
  const [{ values, fields, problem, done }, submit, pending] = useActionState(save, { values: settings, fields: {} });
  const form = useShowProblem(fields);
  return (
    <form ref={form} action={submit} noValidate className="space-y-5">
      <BusinessFields values={values} fields={fields} businessTypes={businessTypes} />
      <Problem>{problem}</Problem>
      <SubmitButton pending={pending}>บันทึก</SubmitButton>
      {done && !pending && (
        <p role="status" className="font-semibold text-brand">
          บันทึกแล้ว
        </p>
      )}
    </form>
  );
}
