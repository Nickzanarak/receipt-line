"use client";

import { useId, useState } from "react";
import type { Values } from "@/app/app/entries/[id]/entry-values";
import { DateField } from "@/components/date-field";
import { BOX, FieldBox, Problem, TextField } from "@/components/form";
import type { Category } from "@/entries/categories";

/** In the part for tax, which most shops never open. */
const TAX_FIELDS = ["vendorTaxId", "branch", "docNumber", "subtotal", "discount", "vat", "wht"];

export interface EntryFieldsProps {
  values: Values;
  /** What is wrong with a field, by its name. */
  problems: Record<string, string>;
  /** What to compare with the bill. */
  checks: Record<string, string>;
  categories: Pick<Category, "direction" | "name">[];
  thisYear: number;
  /** Whether the part for tax is open at first. */
  withTax: boolean;
}

/** All fields of an entry. Give it a new key to fill it with other values. */
export function EntryFields({ values, problems, checks, categories, thisYear, withTax }: EntryFieldsProps) {
  const [direction, setDirection] = useState(values.direction);
  const categoryId = useId();
  /** The choice on each side, for whoever looks at the other side and comes back. */
  const [chosen, setChosen] = useState<Record<string, string>>({ [values.direction]: values.category });
  const isIncome = direction === "income";
  const names = categories.filter((category) => category.direction === direction).map(({ name }) => name);
  const field = (name: string) => ({
    name,
    defaultValue: values[name],
    problem: problems[name],
    check: checks[name],
    autoComplete: "off",
  });
  const amount = (name: string) => ({ ...field(name), inputMode: "decimal" as const });
  const isTaxOpen = withTax || TAX_FIELDS.some((name) => problems[name] || checks[name]);

  return (
    <div className="grid gap-5">
      <FieldBox check={checks.direction}>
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
        <Problem>{problems.direction}</Problem>
      </FieldBox>
      <TextField
        label="ยอดชำระ (บาท)"
        {...amount("total")}
        className={`${BOX} text-3xl! font-bold tabular-nums`}
      />
      <DateField
        label="วันที่บนบิล"
        values={values}
        thisYear={thisYear}
        problem={problems.docDate}
        check={checks.docDate}
      />
      <TextField label={isIncome ? "ได้เงินจาก" : "ร้านหรือผู้ขาย"} {...field("vendorName")} />
      <div>
        <label htmlFor={categoryId} className="font-medium">
          หมวด
        </label>
        {/* Income and expenses have their own categories. */}
        <select
          key={direction}
          id={categoryId}
          name="category"
          defaultValue={names.includes(chosen[direction]) ? chosen[direction] : names.at(-1)}
          onChange={({ target }) => setChosen({ ...chosen, [direction]: target.value })}
          aria-describedby={`${categoryId}-problem`}
          aria-invalid={problems.category ? true : undefined}
          className={BOX}
        >
          {names.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <Problem id={`${categoryId}-problem`}>{problems.category}</Problem>
      </div>
      <TextField label="รายละเอียด" {...field("description")} />
      <div>
        <Choice
          name="paid"
          label={isIncome ? "ได้เงินแล้วหรือยัง" : "จ่ายแล้วหรือยัง"}
          hint="รายการที่ยังไม่จ่ายจะไม่นับในยอดรวม"
          chosen={values.paid}
          options={[
            ["yes", isIncome ? "ได้เงินแล้ว" : "จ่ายแล้ว"],
            ["no", isIncome ? "ยังไม่ได้เงิน" : "ยังไม่จ่าย"],
          ]}
        />
        <Problem>{problems.paid}</Problem>
      </div>
      <details open={isTaxOpen} className="border-t border-line pt-2">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand underline underline-offset-4">
          รายละเอียดภาษีและเอกสาร
        </summary>
        <div className="mt-2 grid gap-5">
          <TextField label="เลขที่เอกสาร" {...field("docNumber")} />
          <TextField label="เลขผู้เสียภาษีของร้าน" {...field("vendorTaxId")} inputMode="numeric" />
          <TextField label="สาขา" {...field("branch")} />
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">
            <TextField label="ก่อนภาษี" {...amount("subtotal")} />
            <TextField label="ส่วนลด" {...amount("discount")} />
            <TextField label="VAT" {...amount("vat")} />
            <TextField label="หัก ณ ที่จ่าย" {...amount("wht")} />
          </div>
        </div>
      </details>
    </div>
  );
}

function Choice({
  name,
  label,
  hint,
  chosen,
  options,
  onChoose,
}: {
  name: string;
  label: string;
  hint?: string;
  chosen: string;
  options: [value: string, label: string][];
  onChoose?: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="font-medium">{label}</legend>
      {hint && <p className="text-sm text-quiet">{hint}</p>}
      <div className="relative mt-1 grid grid-cols-2 gap-1 rounded-control border border-field p-1 before:absolute before:inset-y-1 before:left-1 before:w-[calc(50%-0.375rem)] before:rounded-[0.125rem] before:bg-ink before:transition-[translate] before:duration-350 before:ease-settle has-[label:last-child_:checked]:before:translate-x-[calc(100%+0.25rem)]">
        {options.map(([value, text]) => (
          <label
            key={value}
            className="relative grid min-h-11 cursor-pointer place-items-center rounded-[0.125rem] transition-colors duration-200 has-checked:font-semibold has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name={name}
              value={value}
              defaultChecked={chosen === value}
              onChange={() => onChoose?.(value)}
              className="sr-only"
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
