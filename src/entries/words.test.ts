import { describe, expect, test } from "vitest";
import type { Doubt } from "@/bill/check-bill";
import { doubtText } from "@/entries/words";
import { formatThaiDate } from "@/lib/thai-date";

const plain = { currency: "THB", originalTotalText: null };

describe("a doubt in words", () => {
  test.each<[Doubt["field"], Doubt["why"], string]>([
    ["total", "missing", "อ่านยอดเงินไม่ได้"],
    ["total", "unclear", "ยอดเงิน อ่านไม่ชัด"],
    ["total", "sum_mismatch", "ยอดเงิน บวกแล้วไม่ตรงกับตัวเลขอื่นบนบิล"],
    ["docDate", "missing", "ไม่พบวันที่ ใช้วันที่ส่งบิลไปก่อน"],
    ["docDate", "future_date", "วันที่ อยู่ในอนาคต"],
    ["docNumber", "unclear", "เลขที่เอกสาร อ่านไม่ชัด"],
    ["vendorTaxId", "missing", "เลขผู้เสียภาษีผู้ขาย ไม่พบบนบิล"],
    ["direction", "unsure_direction", "ไม่แน่ใจว่าเป็นเงินเข้าหรือเงินออก"],
  ])("%s %s", (field, why, words) => {
    expect(doubtText({ field, why }, plain)).toBe(words);
  });

  test("about foreign money repeats what is on the bill", () => {
    const doubt: Doubt = { field: "currency", why: "foreign_currency" };
    expect(doubtText(doubt, { currency: "USD", originalTotalText: "45.00" })).toBe(
      "เป็นเงินต่างประเทศ (45.00 USD) ช่วยบอกยอดเป็นบาท",
    );
    expect(doubtText(doubt, { currency: "USD", originalTotalText: null })).toBe(
      "เป็นเงินต่างประเทศ (USD) ช่วยบอกยอดเป็นบาท",
    );
  });
});

test.each([
  ["2026-12-24", "24 ธ.ค. 2569"],
  ["2027-01-01", "1 ม.ค. 2570"],
])("the date %s is shown as %s", (date, shown) => {
  expect(formatThaiDate(date)).toBe(shown);
});
