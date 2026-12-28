"use client";

import { useActionState } from "react";
import { valuesOf } from "@/app/(auth)/form-state";
import { type EntryFormState, saveEntry } from "@/app/app/entries/[id]/actions";
import { EntryFields, type EntryFieldsProps } from "@/app/app/entries/[id]/entry-fields";
import { Problem } from "@/components/form";
import { LogInAgain } from "@/components/log-in-again";
import { Notice } from "@/components/notice";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";
import { useUnsaved } from "@/components/use-unsaved";

const START: EntryFormState = { tries: 0, fields: {} };
const DONE = { saved: "บันทึกแล้ว", confirmed: "บันทึกแล้ว ไม่มีอะไรต้องตรวจในรายการนี้" };

export function EntryForm({
  id,
  seen,
  canConfirm,
  ...fields
}: {
  id: string;
  /** When the entry last changed. */
  seen: number;
  /** Whether something on it waits for a person to say that it is right. */
  canConfirm: boolean;
} & Omit<EntryFieldsProps, "problems">) {
  const [state, submit, pending] = useActionState((last: EntryFormState, data: FormData) => {
    const { tries, before, seen } = last;
    return reach<EntryFormState>(saveEntry(id, last, data), { tries: tries + 1, values: valuesOf(data), before, seen, fields: {} });
  }, START);
  const form = useShowProblem(state.fields);
  const saved = state.before ?? fields.values;
  const version = `${state.tries} ${state.values ? "" : seen}`;
  const { isUnsaved, cameBack, onChange } = useUnsaved(version, saved, state.values !== undefined);
  const button = "min-h-12 flex-1 rounded-control px-4 font-semibold disabled:opacity-60";
  return (
    // noValidate: our own messages are in Thai, those of the browser may not be.
    <form ref={form} action={submit} onChange={onChange} noValidate>
      {cameBack && <Notice className="mb-5">คุณแก้ไว้แต่ยังไม่ได้บันทึก กดบันทึกเพื่อใช้ค่าที่แก้</Notice>}
      <input type="hidden" name="seen" value={state.seen ?? seen} />
      <input type="hidden" name="before" value={JSON.stringify(saved)} />
      <EntryFields
        key={version}
        {...fields}
        values={state.values ?? fields.values}
        problems={state.fields}
      />
      <Problem>{state.problem}</Problem>
      {state.login && <LogInAgain />}
      <p role="status" className={`mt-5 font-semibold ${isUnsaved ? "text-check" : "text-brand"}`}>
        {!pending && (isUnsaved ? "ยังไม่ได้บันทึก" : state.done && DONE[state.done])}
      </p>
      <div className="mt-2 flex gap-2">
        {/* First, so that the Enter key saves and does not confirm. */}
        <button
          type="submit"
          disabled={pending}
          className={`${button} ${canConfirm ? "border border-field bg-card text-brand" : "bg-brand text-white"}`}
        >
          {pending ? "กำลังบันทึก…" : "บันทึก"}
        </button>
        {canConfirm && (
          <button type="submit" name="intent" value="confirm" disabled={pending} className={`${button} bg-brand text-white`}>
            ถูกต้องแล้ว
          </button>
        )}
      </div>
    </form>
  );
}
