"use client";

import { useActionState } from "react";
import { type EntryFormState, saveEntry } from "@/app/app/entries/[id]/actions";
import { EntryFields, type EntryFieldsProps } from "@/app/app/entries/[id]/entry-fields";
import { Problem } from "@/components/form";
import { useShowProblem } from "@/components/use-show-problem";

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
  const [state, submit, pending] = useActionState(saveEntry.bind(null, id), START);
  const form = useShowProblem(state.fields);
  const button = "min-h-12 flex-1 rounded-control px-4 font-semibold disabled:opacity-60";
  return (
    // noValidate: our own messages are in Thai, those of the browser may not be.
    <form ref={form} action={submit} noValidate>
      <input type="hidden" name="seen" value={state.seen ?? seen} />
      <input type="hidden" name="before" value={JSON.stringify(state.before ?? fields.values)} />
      <EntryFields
        key={`${state.tries} ${state.values ? "" : seen}`}
        {...fields}
        values={state.values ?? fields.values}
        problems={state.fields}
      />
      <Problem>{state.problem}</Problem>
      {state.done && !pending && (
        <p role="status" className="mt-5 font-semibold text-brand">
          {DONE[state.done]}
        </p>
      )}
      <div className="mt-5 flex gap-2">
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
