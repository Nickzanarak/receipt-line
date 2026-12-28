"use client";

import { useActionState } from "react";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { type FormState, valuesOf } from "@/app/(auth)/form-state";
import { submitSignUp } from "@/app/(auth)/sign-up/actions";
import { BusinessFields } from "@/components/business-fields";
import { Problem, SubmitButton, TextField } from "@/components/form";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";

export function SignUpForm({ name, businessTypes }: { name: string; businessTypes: string[] }) {
  const [{ values, fields, problem }, submit, pending] = useActionState(
    (last: FormState, data: FormData) => reach<FormState>(submitSignUp(last, data), { values: valuesOf(data), fields: {} }),
    { values: { name }, fields: {} },
  );
  const form = useShowProblem(fields);
  const invalid = (id: string) => (fields[id] ? true : undefined);
  const field = (id: string) => ({ name: id, defaultValue: values[id], problem: fields[id] });

  return (
    // noValidate: our own messages are in Thai, those of the browser may not be.
    <form ref={form} action={submit} noValidate className="mt-6 space-y-5">
      <TextField
        label="รหัสเชิญ"
        autoComplete="off"
        autoCapitalize="characters"
        placeholder="ABCDE-FGHJK"
        {...field("code")}
      />
      <BusinessFields values={values} fields={fields} businessTypes={businessTypes} />
      {(
        [
          ["terms", "/terms", "ข้อกำหนดการใช้งาน"],
          ["privacy", "/privacy", "นโยบายข้อมูลส่วนบุคคล"],
        ] as const
      ).map(([id, href, label]) => (
        <div key={id}>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              name={id}
              value={POLICY_VERSIONS[id]}
              defaultChecked={values[id] === POLICY_VERSIONS[id]}
              aria-invalid={invalid(id)}
            />
            <span>
              ยอมรับ
              <a href={href} target="_blank" className="underline">
                {label}
              </a>
            </span>
          </label>
          <Problem>{fields[id]}</Problem>
        </div>
      ))}
      <Problem>{problem}</Problem>
      <SubmitButton pending={pending}>สมัครใช้งาน</SubmitButton>
    </form>
  );
}
