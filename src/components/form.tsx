import type { ComponentProps, ReactNode } from "react";

// The margin keeps the label in view when the page jumps to a field.
export const BOX =
  "mt-1 min-h-12 w-full min-w-0 scroll-mt-24 rounded-control border border-field bg-card px-3 py-2 text-base";

/** Text under a field that says what is wrong with it. */
export function Problem({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-sm text-problem">
      {children}
    </p>
  );
}

/** A field, marked when a person should compare it with the bill. */
export function FieldBox({ check, children }: { check?: string; children: ReactNode }) {
  if (!check) return <div className="min-w-0">{children}</div>;
  return (
    <div className="-mx-2 min-w-0 rounded-control bg-check-paper px-2 py-2">
      {children}
      <p className="mt-1 text-sm font-semibold text-check">{check}</p>
    </div>
  );
}

export function TextField({
  label,
  hint,
  check,
  problem,
  name,
  ...input
}: {
  label: string;
  hint?: string;
  /** What to compare with the bill. */
  check?: string;
  problem?: string;
  name: string;
} & ComponentProps<"input">) {
  return (
    <FieldBox check={check}>
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${name}-hint`} className="text-sm text-quiet">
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
    </FieldBox>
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
      className="w-full rounded-control bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60"
    >
      {pending ? "กำลังบันทึก…" : children}
    </button>
  );
}
