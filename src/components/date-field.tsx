import { useId } from "react";
import { BOX, FieldBox, Problem } from "@/components/form";
import { formatThaiMonthInFull } from "@/lib/thai-date";

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: i + 1,
  name: formatThaiMonthInFull(`2026-${String(i + 1).padStart(2, "0")}`).split(" ")[0],
}));
const YEARS_BACK = 10;

/**
 * Three lists. The date picker of many phones counts years in the Common Era,
 * and people would type 2569 into it.
 */
export function DateField({
  label,
  check,
  problem,
  prefix = "",
  values,
  thisYear,
  isOptional = false,
}: {
  label: string;
  check?: string;
  problem?: string;
  /** Sets two dates in one form apart: "from" makes "fromDay" and so on. */
  prefix?: string;
  /** Has "day", "month" and "year", in the Common Era. */
  values: Record<string, string>;
  thisYear: number;
  /** Whether it can be left open. */
  isOptional?: boolean;
}) {
  const id = useId();
  const years = Array.from({ length: YEARS_BACK + 2 }, (_, i) => thisYear + 1 - i);
  const nameOf = (part: string) => (prefix ? prefix + part[0].toUpperCase() + part.slice(1) : part);
  const chosen = Number(values[nameOf("year")]);
  if (chosen && !years.includes(chosen)) years.push(chosen);
  const select = (name: string, title: string, options: { value: number; name: string | number }[]) => (
    <select
      name={nameOf(name)}
      defaultValue={values[nameOf(name)]}
      aria-label={title}
      aria-invalid={problem ? true : undefined}
      aria-describedby={`${id}-check ${id}-problem`}
      className={BOX}
    >
      {isOptional && <option value="">ไม่ระบุ</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.name}
        </option>
      ))}
    </select>
  );
  return (
    <FieldBox check={check} checkId={`${id}-check`}>
      <fieldset>
        <legend className="font-medium">{label}</legend>
        <div className="grid grid-cols-[1fr_1.7fr_1.2fr] gap-2">
          {select("day", "วัน", DAYS.map((day) => ({ value: day, name: day })))}
          {select("month", "เดือน", MONTHS)}
          {select("year", "ปี พ.ศ.", years.map((year) => ({ value: year, name: year + 543 })))}
        </div>
        <Problem id={`${id}-problem`}>{problem}</Problem>
      </fieldset>
    </FieldBox>
  );
}
