import type { ComponentProps, ReactNode } from "react";

// The margin keeps the label in view when the page jumps to a field.
const BOX = "mt-1 w-full scroll-mt-24 rounded-lg border border-neutral-400 bg-white px-3 py-2 text-base";

/** Text under a field that says what is wrong with it. */
export function Problem({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-red-700">
      {children}
    </p>
  );
}

export function TextField({
  label,
  hint,
  problem,
  name,
  ...input
}: { label: string; hint?: string; problem?: string; name: string } & ComponentProps<"input">) {
  return (
    <div>
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-neutral-600">
          {hint}
        </p>
      )}
      <input
        id={name}
        name={name}
        className={BOX}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${name}-hint ${name}-problem`}
        {...input}
      />
      <Problem id={`${name}-problem`}>{problem}</Problem>
    </div>
  );
}

export function SelectField({
  label,
  problem,
  name,
  options,
  ...select
}: { label: string; problem?: string; name: string; options: string[] } & ComponentProps<"select">) {
  return (
    <div>
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      {/* A sent form is reset, and a select only keeps its choice when it is made anew. */}
      <select
        key={String(select.defaultValue)}
        id={name}
        name={name}
        className={BOX}
        aria-invalid={problem ? true : undefined}
        {...select}
      >
        <option value="">ไม่ระบุ</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <Problem>{problem}</Problem>
    </div>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-lg bg-neutral-900 px-4 py-3 font-semibold text-white disabled:opacity-60"
    >
      {pending ? "กำลังบันทึก…" : children}
    </button>
  );
}
