"use client";

import { useActionState } from "react";
import { submitSignUp } from "@/app/(auth)/sign-up/actions";
import { Problem, SelectField, SubmitButton, TextField } from "@/components/form";
import { useShowProblem } from "@/components/use-show-problem";

export function SignUpForm({ name, businessTypes }: { name: string; businessTypes: string[] }) {
  const [{ values, fields, problem }, submit, pending] = useActionState(submitSignUp, {
    values: { name },
    fields: {},
  });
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
      <TextField
        label="ชื่อของคุณ"
        hint="ใส่ให้ตรงกับชื่อบัญชีธนาคาร ระบบใช้ดูว่าสลิปเป็นเงินเข้าหรือเงินออก"
        autoComplete="name"
        {...field("name")}
      />
      <TextField label="ชื่อธุรกิจ" autoComplete="organization" {...field("businessName")} />
      <SelectField label="ประเภทธุรกิจ (ไม่บังคับ)" options={businessTypes} {...field("businessType")} />
      <fieldset>
        <legend className="font-medium">จดทะเบียนภาษีมูลค่าเพิ่ม (VAT) หรือยัง</legend>
        {[
          ["no", "ยังไม่จด"],
          ["yes", "จดแล้ว"],
        ].map(([value, label]) => (
          <label key={value} className="mr-6 inline-flex items-center gap-2 py-2">
            <input
              type="radio"
              name="vat"
              value={value}
              defaultChecked={values.vat === value}
              data-invalid={invalid("vat")}
            />
            {label}
          </label>
        ))}
        <Problem>{fields.vat}</Problem>
      </fieldset>
      <TextField
        label="เลขประจำตัวผู้เสียภาษี (ไม่บังคับ)"
        hint="13 หลัก ช่วยให้รู้ว่าใบกำกับภาษีออกให้คุณหรือไม่"
        inputMode="numeric"
        autoComplete="off"
        {...field("taxId")}
      />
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
              defaultChecked={values[id] === "on"}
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
