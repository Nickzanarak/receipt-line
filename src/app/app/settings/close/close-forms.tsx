"use client";

import { useActionState } from "react";
import { close, type CloseState, keep } from "@/app/app/settings/close/actions";
import { Problem, TextField } from "@/components/form";
import { reach } from "@/components/reach";

const START: CloseState = {};

export function CloseForm({ businessName }: { businessName: string }) {
  const [{ name, problem }, submit, pending] = useActionState(
    (last: CloseState, data: FormData) => reach<CloseState>(close(last, data), { name: String(data.get("name") ?? "") }),
    START,
  );
  return (
    <form action={submit} noValidate>
      <TextField
        label="พิมพ์ชื่อธุรกิจเพื่อยืนยัน"
        hint={businessName}
        name="name"
        defaultValue={name}
        problem={problem}
        autoComplete="off"
      />
      <button
        type="submit"
        disabled={pending}
        className="mt-4 min-h-12 w-full rounded-control bg-problem px-4 font-semibold text-white disabled:opacity-60"
      >
        {pending ? "กำลังปิดบัญชี…" : "ปิดบัญชีและลบข้อมูล"}
      </button>
    </form>
  );
}

/** Takes the closing back. */
export function KeepButton() {
  const [{ problem }, submit, pending] = useActionState(() => reach<CloseState>(keep(), START), START);
  return (
    <form action={submit}>
      <button type="submit" disabled={pending} className="min-h-11 font-semibold underline disabled:opacity-60">
        ยกเลิกการลบ
      </button>
      <Problem>{problem}</Problem>
    </form>
  );
}
