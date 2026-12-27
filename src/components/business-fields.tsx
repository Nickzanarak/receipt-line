import { Problem, SelectField, TextField } from "@/components/form";

/** What we ask about a person and their business, when they sign up and in the settings. */
export function BusinessFields({
  values,
  fields,
  businessTypes,
}: {
  values: Record<string, string>;
  /** What is wrong with each field. */
  fields: Record<string, string>;
  businessTypes: string[];
}) {
  const field = (id: string) => ({ name: id, defaultValue: values[id], problem: fields[id] });
  return (
    <>
      <TextField
        label="ชื่อของคุณ"
        hint="ใส่ให้ตรงกับชื่อบัญชีธนาคาร ระบบใช้ดูว่าสลิปเป็นเงินเข้าหรือเงินออก"
        autoComplete="name"
        {...field("name")}
      />
      <TextField label="ชื่อธุรกิจ" autoComplete="organization" {...field("businessName")} />
      <SelectField label="ประเภทธุรกิจ (ไม่บังคับ)" options={businessTypes} {...field("businessType")} />
      <fieldset>
        <legend className="font-medium">จดทะเบียนภาษีมูลค่าเพิ่ม (VAT) หรือยัง</legend>
        {[
          ["no", "ยังไม่จด"],
          ["yes", "จดแล้ว"],
        ].map(([value, label]) => (
          <label key={value} className="mr-6 inline-flex min-h-11 items-center gap-2 py-2">
            <input
              type="radio"
              name="vat"
              value={value}
              defaultChecked={values.vat === value}
              className="size-5 accent-brand"
              data-invalid={fields.vat ? true : undefined}
            />
            {label}
          </label>
        ))}
        <Problem>{fields.vat}</Problem>
      </fieldset>
      <TextField
        label="เลขประจำตัวผู้เสียภาษี (ไม่บังคับ)"
        hint="13 หลัก ช่วยให้รู้ว่าใบกำกับภาษีออกให้คุณหรือไม่"
        inputMode="numeric"
        autoComplete="off"
        {...field("taxId")}
      />
    </>
  );
}
