"use client";

import { useActionState } from "react";
import { accept, type AcceptState } from "@/app/app/accept";
import { Problem } from "@/components/form";
import { reach } from "@/components/reach";

const START: AcceptState = {};

/** `shown` are the versions that the page has links to. */
export function AcceptButton({ shown }: { shown: Record<string, string> }) {
  const [{ problem }, submit, pending] = useActionState(() => reach<AcceptState>(accept(shown), START), START);
  return (
    <form action={submit}>
      <button type="submit" disabled={pending} className="min-h-11 font-semibold underline disabled:opacity-60">
        อ่านแล้ว ยอมรับ
      </button>
      <Problem>{problem}</Problem>
    </form>
  );
}
