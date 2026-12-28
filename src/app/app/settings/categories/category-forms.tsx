"use client";

import { useActionState, useState } from "react";
import { add, type CategoryState, remove, rename } from "@/app/app/settings/categories/actions";
import { BOX, Problem } from "@/components/form";
import { reach } from "@/components/reach";
import type { Direction } from "@/bill/check-bill";
import type { CategoryInUse } from "@/entries/edit-categories";

const START: CategoryState = { tries: 0 };
const typedName = ({ tries }: CategoryState, data: FormData) => ({ tries: tries + 1, name: String(data.get("name") ?? "") });
const MAIN = "min-h-12 shrink-0 rounded-control bg-brand px-4 font-semibold text-white disabled:opacity-60";
const QUIET = "min-h-11 px-2 font-semibold text-brand underline";

export function AddCategory({ direction, label }: { direction: Direction; label: string }) {
  const [state, submit, pending] = useActionState(
    (last: CategoryState, data: FormData) => reach<CategoryState>(add(direction, last, data), typedName(last, data)),
    START,
  );
  return (
    <form action={submit} noValidate className="mt-3 border-t border-line pt-4">
      <label htmlFor={`new-${direction}`} className="font-medium">
        {label}
      </label>
      <div className="flex items-end gap-2">
        <input
          key={state.tries}
          id={`new-${direction}`}
          name="name"
          defaultValue={state.name}
          autoComplete="off"
          aria-invalid={state.problem ? true : undefined}
          className={BOX}
        />
        <button type="submit" disabled={pending} className={MAIN}>
          เพิ่ม
        </button>
      </div>
      <Problem>{state.problem}</Problem>
    </form>
  );
}

/** One category, with its name to change once it has been opened. */
export function CategoryLine({ category }: { category: CategoryInUse }) {
  const { name, count, isFixed } = category;
  const [mode, setMode] = useState<"closed" | "open" | "removing">("closed");
  const close = () => setMode("closed");
  if (mode === "closed" || isFixed) {
    return (
      <div className="flex min-h-12 items-center justify-between gap-3">
        <span className="min-w-0 break-words">
          {name}
          <span className="block text-sm text-quiet">
            {isFixed ? "รายการที่ไม่เข้าหมวดอื่น แก้หรือลบหมวดนี้ไม่ได้" : `${count.toLocaleString("en")} รายการ`}
          </span>
        </span>
        {!isFixed && (
          <button type="button" aria-label={`แก้ไขหมวด ${name}`} onClick={() => setMode("open")} className={QUIET}>
            แก้ไข
          </button>
        )}
      </div>
    );
  }
  return mode === "open" ? (
    <Rename category={category} onClose={close} onRemove={() => setMode("removing")} />
  ) : (
    <Remove category={category} onClose={close} />
  );
}

interface EditProps {
  category: CategoryInUse;
  onClose: () => void;
}

function Rename({ category: { id, name }, onClose, onRemove }: EditProps & { onRemove: () => void }) {
  const [state, submit, pending] = useActionState(async (last: CategoryState, data: FormData) => {
    const next: CategoryState = await reach(rename(id, last, data), typedName(last, data));
    if (next.done) onClose();
    return next;
  }, START);
  return (
    <form action={submit} noValidate className="py-2">
      <div className="flex items-end gap-2">
        <input
          key={state.tries}
          name="name"
          defaultValue={state.name ?? name}
          aria-label={`ชื่อใหม่ของหมวด ${name}`}
          autoComplete="off"
          autoFocus
          aria-invalid={state.problem ? true : undefined}
          className={BOX}
        />
        <button type="submit" disabled={pending} className={MAIN}>
          บันทึก
        </button>
      </div>
      <Problem>{state.problem}</Problem>
      <div className="mt-1 flex justify-between">
        <button type="button" onClick={onClose} className={QUIET}>
          ยกเลิก
        </button>
        <button type="button" onClick={onRemove} className="min-h-11 px-2 text-problem underline">
          ลบหมวดนี้
        </button>
      </div>
    </form>
  );
}

function Remove({ category: { id, name, count }, onClose }: EditProps) {
  const [state, submit, pending] = useActionState(
    (last: CategoryState) => reach<CategoryState>(remove(id, last), { tries: last.tries + 1 }),
    START,
  );
  return (
    <form action={submit} className="py-3">
      <p>
        ลบหมวด “{name}” ใช่ไหม
        {count > 0 && ` ${count.toLocaleString("en")} รายการในหมวดนี้จะย้ายไปหมวดอื่นๆ และย้ายกลับทีเดียวไม่ได้`}
      </p>
      <Problem>{state.problem}</Problem>
      <div className="mt-2 flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="min-h-12 rounded-control bg-problem px-4 font-semibold text-white disabled:opacity-60"
        >
          ลบหมวด
        </button>
        <button type="button" onClick={onClose} className={QUIET}>
          ไม่ลบ
        </button>
      </div>
    </form>
  );
}
