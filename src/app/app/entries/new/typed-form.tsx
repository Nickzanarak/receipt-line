"use client";

import { useActionState, useState } from "react";
import { EntryFields, type EntryFieldsProps } from "@/app/app/entries/[id]/entry-fields";
import { addTyped, type TypedFormState } from "@/app/app/entries/new/actions";
import { Problem, SubmitButton } from "@/components/form";
import { useShowProblem } from "@/components/use-show-problem";

const START: TypedFormState = { tries: 0, fields: {} };

export function TypedForm({
  formId,
  ...fields
}: { formId: string } & Pick<EntryFieldsProps, "values" | "categories" | "thisYear">) {
  // The first one stays: the page is made anew while bills are being sent.
  const [id] = useState(formId);
  const [state, submit, pending] = useActionState(addTyped.bind(null, id), START);
  const form = useShowProblem(state.fields);
  return (
    <form ref={form} action={submit} noValidate>
      <EntryFields
        key={state.tries}
        {...fields}
        values={state.values ?? fields.values}
        problems={state.fields}
        checks={{}}
        withTax={false}
      />
      <Problem>{state.problem}</Problem>
      <div className="mt-5">
        <SubmitButton pending={pending}>บันทึก</SubmitButton>
      </div>
    </form>
  );
}
