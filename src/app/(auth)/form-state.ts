/** What a form shows again after it was sent and something was wrong. */
export interface FormState {
  values: Record<string, string>;
  /** What is wrong with each field. */
  fields: Record<string, string>;
  /** What went wrong that no field can repair. */
  problem?: string;
  done?: boolean;
  /** The login has ended. */
  login?: true;
}

export const TRY_AGAIN = "บันทึกไม่สำเร็จ ข้อมูลที่กรอกยังอยู่ กรุณาลองอีกครั้ง";

export const valuesOf = (data: FormData): Record<string, string> =>
  Object.fromEntries(
    // React adds fields of its own, which start with a dollar sign.
    [...data].filter((entry): entry is [string, string] => typeof entry[1] === "string" && !entry[0].startsWith("$")),
  );
