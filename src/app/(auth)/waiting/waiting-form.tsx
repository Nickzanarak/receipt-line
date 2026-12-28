"use client";

import { useActionState } from "react";
import { type FormState, valuesOf } from "@/app/(auth)/form-state";
import { submitWaiting } from "@/app/(auth)/waiting/actions";
import { Problem, SubmitButton, TextField } from "@/components/form";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";

export function WaitingForm({ name }: { name: string }) {
  const [{ values, fields, problem, done }, submit, pending] = useActionState(
    (last: FormState, data: FormData) => reach<FormState>(submitWaiting(last, data), { values: valuesOf(data), fields: {} }),
    { values: { name }, fields: {} },
  );
  const form = useShowProblem(fields);
  if (done) return <p role="status" className="mt-6">ลงชื่อแล้ว เราจะติดต่อกลับเมื่อถึงคิวของคุณ</p>;

  const field = (id: string) => ({ name: id, defaultValue: values[id], problem: fields[id] });
  return (
    <form ref={form} action={submit} noValidate className="mt-6 space-y-5">
      <TextField label="ชื่อของคุณ" autoComplete="name" {...field("name")} />
      <TextField
        label="เบอร์โทรหรืออีเมล"
        hint="ใช้ติดต่อเรื่องรหัสเชิญเท่านั้น"
        autoComplete="off"
        {...field("contact")}
      />
      <p className="text-sm text-quiet">
        เราเก็บชื่อและช่องทางติดต่อนี้ตาม
        <a href="/privacy" target="_blank" className="underline">
          นโยบายข้อมูลส่วนบุคคล
        </a>
      </p>
      <Problem>{problem}</Problem>
      <SubmitButton pending={pending}>ลงชื่อรอคิว</SubmitButton>
    </form>
  );
}
