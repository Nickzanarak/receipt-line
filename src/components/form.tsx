import { type ComponentProps, type ReactNode, useId } from "react";
import { Scribble } from "@/components/pen";

// The margin keeps the label in view when the page jumps to a field.
export const BOX =
  "mt-1 min-h-12 w-full min-w-0 scroll-mt-24 rounded-control border border-field bg-paper px-3 py-2 text-base transition-[border-color,box-shadow] duration-200 focus:border-brand focus:shadow-[inset_0_-3px_0_var(--color-brand)]";

/** Text under a field that says what is wrong with it. */
export function Problem({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1 animate-rise text-sm font-semibold text-problem">
      {children}
    </p>
  );
}

/** A field, circled when a person should compare it with the bill. */
export function FieldBox({ check, checkId, children }: { check?: string; checkId?: string; children: ReactNode }) {
  if (!check) return <div className="min-w-0">{children}</div>;
  return (
    <div className="relative -mx-3 min-w-0 px-3 py-2">
      <span aria-hidden="true" style={{ "--after": "0.5s" }} className="circled pointer-events-none absolute inset-0 animate-write" />
      {children}
      <p id={checkId} style={{ "--after": "0.9s" }} className="mt-1 animate-write font-pen text-lg leading-snug text-check">
        {check}
      </p>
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
  // Not the name: the page before this one stays in the document, hidden, and can have the same field.
  const id = useId();
  return (
    <FieldBox check={check} checkId={`${id}-check`}>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-quiet">
          {hint}
        </p>
      )}
      <input
        id={id}
        name={name}
        className={BOX}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${id}-hint ${id}-check ${id}-problem`}
        {...input}
      />
      <Problem id={`${id}-problem`}>{problem}</Problem>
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
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {/* A sent form is reset, and a select only keeps its choice when it is made anew. */}
      <select
        key={String(select.defaultValue)}
        id={id}
        name={name}
        className={BOX}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${id}-problem`}
        {...select}
      >
        <option value="">ไม่ระบุ</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <Problem id={`${id}-problem`}>{problem}</Problem>
    </div>
  );
}

/** In a button that was pressed. */
export const Pending = ({ children }: { children: string }) => (
  <span className="flex items-center gap-2">
    <Scribble className="h-5 w-10" />
    {children}
  </span>
);

export function SubmitButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn btn-main w-full"
    >
      {pending ? <Pending>กำลังบันทึก…</Pending> : children}
    </button>
  );
}
