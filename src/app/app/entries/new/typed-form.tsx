"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { valuesOf } from "@/app/(auth)/form-state";
import { EntryFields, type EntryFieldsProps } from "@/app/app/entries/[id]/entry-fields";
import { addTyped, type TypedFormState } from "@/app/app/entries/new/actions";
import { Problem, SubmitButton } from "@/components/form";
import { LogInAgain } from "@/components/log-in-again";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";

export function TypedForm({
  formId,
  ...fields
}: { formId: string } & Pick<EntryFieldsProps, "values" | "categories" | "thisYear">) {
  const router = useRouter();
  const [state, submit, pending] = useActionState(
    async (last: TypedFormState, data: FormData) => {
      const typed = { tries: last.tries + 1, values: valuesOf(data), fields: {}, formId: last.formId };
      const next: TypedFormState = await reach(addTyped(last, data), typed);
      if (next.goTo) router.push(next.goTo);
      return next;
    },
    // The first ID stays: the page is made anew while bills are being sent.
    { tries: 0, fields: {}, formId },
  );
  const form = useShowProblem(state.fields);
  return (
    <form ref={form} action={submit} noValidate>
      <input type="hidden" name="formId" value={state.formId} />
      <EntryFields
        key={state.tries}
        {...fields}
        values={state.values ?? fields.values}
        problems={state.fields}
        checks={{}}
        withTax={false}
      />
      <Problem>{state.problem}</Problem>
      {state.login && <LogInAgain />}
      <div className="mt-5">
        <SubmitButton pending={pending}>บันทึก</SubmitButton>
      </div>
    </form>
  );
}
