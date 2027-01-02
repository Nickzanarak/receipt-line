"use client";

import { useId, useState } from "react";
import type { Values } from "@/app/app/entries/[id]/entry-values";
import { Choice } from "@/components/choice";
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
  const [paid, setPaid] = useState(values.paid);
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
          onChoose={setPaid}
          options={[
            ["yes", isIncome ? "ได้เงินแล้ว" : "จ่ายแล้ว"],
            ["no", isIncome ? "ยังไม่ได้เงิน" : "ยังไม่จ่าย"],
          ]}
        />
        <Problem>{problems.paid}</Problem>
      </div>
      {/* Hidden and not gone: a day that was set before stays as it is. */}
      <div hidden={paid === "yes"}>
        <DateField
          label={isIncome ? "กำหนดรับเงิน" : "ครบกำหนดจ่าย"}
          prefix="due"
          values={values}
          thisYear={thisYear}
          problem={problems.dueDate}
          isOptional
        />
        <p className="mt-1 text-sm text-quiet">ถ้าเลือกวันไว้ บอทจะเตือนใน LINE ก่อนถึงวัน 1 วัน</p>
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
