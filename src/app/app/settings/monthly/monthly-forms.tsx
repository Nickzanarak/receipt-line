"use client";

import { type ReactNode, useActionState, useId, useState } from "react";
import { valuesOf } from "@/app/(auth)/form-state";
import type { Values } from "@/app/app/entries/[id]/entry-values";
import { add, end, type MonthlyState, pause, save } from "@/app/app/settings/monthly/actions";
import { Choice } from "@/components/choice";
import { BOX, Problem, SubmitButton, TextField } from "@/components/form";
import { LogInAgain } from "@/components/log-in-again";
import { Stamp } from "@/components/pen";
import { reach } from "@/components/reach";
import { useShowProblem } from "@/components/use-show-problem";
import type { Category } from "@/entries/categories";

type Categories = Pick<Category, "direction" | "name">[];
const START: MonthlyState = { tries: 0, fields: {} };
const QUIET = "link min-h-11 px-2 font-semibold";
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function AddMonthly({ formId, blank, categories }: { formId: string; blank: Values; categories: Categories }) {
  const [state, submit, pending] = useActionState(
    (last: MonthlyState, data: FormData) =>
      reach<MonthlyState>(add(last, data), { tries: last.tries + 1, values: valuesOf(data), fields: {}, formId: last.formId }),
    { ...START, formId },
  );
  const form = useShowProblem(state.fields);
  return (
    <form ref={form} action={submit} noValidate>
      <input type="hidden" name="formId" value={state.formId} />
      <Fields key={state.tries} values={state.values ?? blank} problems={state.fields} categories={categories} />
      <Wrong state={state} />
      <div className="mt-5">
        <SubmitButton pending={pending}>ตั้งรายการประจำ</SubmitButton>
      </div>
      <p role="status" className="mt-3 font-semibold text-brand">
        {!pending && state.done && <Stamp>ตั้งแล้ว</Stamp>}
      </p>
    </form>
  );
}

interface LineProps {
  id: string;
  name: string;
  values: Values;
  paused: boolean;
  categories: Categories;
  /** What the line says while it is closed. */
  children: ReactNode;
}

/** One of them, with its fields once it has been opened. */
export function MonthlyLine({ children, ...line }: LineProps) {
  const [mode, setMode] = useState<"closed" | "open" | "ending">("closed");
  const close = () => setMode("closed");
  if (mode === "open") return <Edit {...line} onClose={close} onEnd={() => setMode("ending")} />;
  if (mode === "ending") return <End {...line} onClose={close} />;
  return (
    <div className="flex min-h-18 items-center justify-between gap-3 py-2">
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" aria-label={`แก้ไข ${line.name}`} onClick={() => setMode("open")} className={QUIET}>
        แก้ไข
      </button>
    </div>
  );
}

type OpenProps = Omit<LineProps, "children"> & { onClose: () => void };

function Edit({ id, values, paused, categories, onClose, onEnd }: OpenProps & { onEnd: () => void }) {
  const [state, submit, pending] = useActionState(async (last: MonthlyState, data: FormData) => {
    const typed = { tries: last.tries + 1, values: valuesOf(data), fields: {} };
    // The button that was pressed comes along with the fields.
    const { intent, ...fields } = typed.values;
    const sent = intent === "pause" ? pause(id, !paused, last) : save(id, last, data);
    const next = await reach<MonthlyState>(sent, { ...typed, values: fields });
    if (next.done) onClose();
    return { ...next, values: next.values ?? fields };
  }, START);
  const form = useShowProblem(state.fields);
  return (
    <form ref={form} action={submit} noValidate className="py-4">
      <Fields key={state.tries} values={state.values ?? values} problems={state.fields} categories={categories} />
      <p className="mt-3 text-sm text-quiet">มีผลกับเดือนถัดไป รายการที่จดไว้แล้วไม่เปลี่ยน</p>
      <Wrong state={state} />
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={pending} className="btn btn-main flex-1">
          บันทึก
        </button>
        <button type="submit" name="intent" value="pause" disabled={pending} className="btn btn-line flex-1">
          {paused ? "ใช้ต่อ" : "หยุดชั่วคราว"}
        </button>
      </div>
      <div className="mt-2 flex justify-between">
        <button type="button" onClick={onClose} className={QUIET}>
          ปิด
        </button>
        <button type="button" onClick={onEnd} className="min-h-11 px-2 text-problem underline underline-offset-4">
          ยกเลิกรายการนี้
        </button>
      </div>
    </form>
  );
}

function End({ id, name, onClose }: OpenProps) {
  const [state, submit, pending] = useActionState(
    (last: MonthlyState) => reach<MonthlyState>(end(id, last), { tries: last.tries + 1, fields: {} }),
    START,
  );
  return (
    <form action={submit} className="py-4">
      <p>ยกเลิกรายการประจำ “{name}” ใช่ไหม รายการที่จดไว้แล้วยังอยู่</p>
      <Wrong state={state} />
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={pending} className="btn bg-problem text-paper">
          ยกเลิกรายการ
        </button>
        <button type="button" onClick={onClose} className={QUIET}>
          เก็บไว้
        </button>
      </div>
    </form>
  );
}

const Wrong = ({ state: { problem, login } }: { state: MonthlyState }) => (
  <>
    <Problem>{problem}</Problem>
    {login && <LogInAgain />}
  </>
);

function Fields({ values, problems, categories }: { values: Values; problems: Record<string, string>; categories: Categories }) {
  const [direction, setDirection] = useState(values.direction);
  const id = useId();
  const isIncome = direction === "income";
  const names = categories.filter((category) => category.direction === direction).map(({ name }) => name);
  const field = (name: string) => ({ name, defaultValue: values[name], problem: problems[name], autoComplete: "off" });
  return (
    <div className="grid gap-5">
      <Choice
        name="direction"
        label="เงินเข้าหรือเงินออก"
        chosen={values.direction}
        onChoose={setDirection}
        options={[
          ["expense", "รายจ่าย"],
          ["income", "รายรับ"],
        ]}
      />
      <TextField label="ชื่อรายการ" {...field("description")} placeholder={isIncome ? "เช่น ค่าเช่าห้องที่ได้รับ" : "เช่น ค่าเช่า"} />
      <TextField label="ยอดต่อเดือน (บาท)" {...field("total")} inputMode="decimal" />
      <div>
        <label htmlFor={`${id}-day`} className="font-medium">
          {isIncome ? "ได้เงินทุกวันที่" : "จ่ายทุกวันที่"}
        </label>
        <select id={`${id}-day`} name="day" defaultValue={values.day} className={BOX}>
          {DAYS.map((day) => (
            <option key={day} value={day}>
              {day === 31 ? "สิ้นเดือน" : day}
            </option>
          ))}
        </select>
        <Problem>{problems.day}</Problem>
      </div>
      <div>
        <label htmlFor={`${id}-category`} className="font-medium">
          หมวด
        </label>
        <select key={direction} id={`${id}-category`} name="category" defaultValue={names.includes(values.category) ? values.category : names.at(-1)} className={BOX}>
          {names.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <Problem>{problems.category}</Problem>
      </div>
    </div>
  );
}
