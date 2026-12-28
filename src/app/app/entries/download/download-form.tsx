"use client";

import { useActionState, useState } from "react";
import { valuesOf } from "@/app/(auth)/form-state";
import { type DownloadState, prepareDownload } from "@/app/app/entries/download/actions";
import { DateField } from "@/components/date-field";
import { DownloadReady, startDownload } from "@/components/download-ready";
import { Problem } from "@/components/form";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";

const START: DownloadState = { tries: 0, fields: {} };

export function DownloadForm({
  ranges,
  values: first,
  thisYear,
}: {
  ranges: { value: string; label: string; hint: string }[];
  values: Record<string, string>;
  thisYear: number;
}) {
  const [state, submit, pending] = useActionState(async (last: DownloadState, data: FormData) => {
    const typed: DownloadState = { tries: last.tries + 1, values: valuesOf(data), fields: {} };
    const next: DownloadState = await reach(prepareDownload(last, data), typed);
    if (next.ready) startDownload(next.ready.address);
    return next;
  }, START);
  const values = { ...first, ...state.values };
  const [range, setRange] = useState(first.range);
  const form = useShowProblem(state.fields);
  return (
    <form ref={form} action={submit} noValidate>
      <fieldset key={`range ${state.tries}`}>
        <legend className="font-medium">เลือกช่วงเวลา ตามวันที่บนบิล</legend>
        <div className="mt-1 divide-y divide-line">
          {ranges.map(({ value, label, hint }) => (
            <label key={value} className="flex min-h-14 items-center gap-3 py-2">
              <input
                type="radio"
                name="range"
                value={value}
                defaultChecked={value === values.range}
                onChange={() => setRange(value)}
                className="size-5 accent-brand"
              />
              <span>
                {label}
                <span className="block text-sm text-quiet">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {range === "dates" && (
        <div key={`dates ${state.tries}`} className="mt-2 grid gap-4">
          <DateField label="ตั้งแต่" prefix="from" values={values} thisYear={thisYear} problem={state.fields.from} />
          <DateField label="ถึง" prefix="to" values={values} thisYear={thisYear} problem={state.fields.to} />
        </div>
      )}
      <Problem>{state.problem}</Problem>
      <button
        type="submit"
        disabled={pending}
        className="mt-5 min-h-12 w-full rounded-control bg-brand px-4 font-semibold text-white disabled:opacity-60"
      >
        {pending ? "กำลังเตรียมไฟล์…" : "โหลดเป็น Excel"}
      </button>
      {state.ready && !pending && (
        <DownloadReady what={`ไฟล์ ${state.ready.count.toLocaleString("en")} รายการ`} address={state.ready.address} />
      )}
    </form>
  );
}
