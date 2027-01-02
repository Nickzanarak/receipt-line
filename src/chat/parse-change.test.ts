import { describe, expect, test } from "vitest";
import { parseChange } from "@/chat/parse-change";

const TODAY = "2026-12-26";
const change = (text: string) => {
  const parsed = parseChange(text, TODAY);
  return parsed.kind === "change" ? parsed.change : parsed.kind;
};

describe("a correction", () => {
  test.each([
    ["ยอด 1,248", { total: 124800 }],
    ["ยอดจริง 1,248", { total: 124800 }],
    ["ยอดเงิน: 1248.50 บาท", { total: 124850 }],
    ["ยอด ๑,๒๔๘", { total: 124800 }],
    ["ราคา=99", { total: 9900 }],
    ["1,248", { total: 124800 }],
    ["1248 บาท", { total: 124800 }],
    ["แก้ ยอด 1,248", { total: 124800 }],
    ["แก้ไขยอด 1,248", { total: 124800 }],
    ["แก้ยอดเป็น 1,248", { total: 124800 }],
    ["จาก 500 เป็น 600", { total: 60000 }],
    ["แก้จาก 500 บาท เป็น 600 บาท", { total: 60000 }],
    ["ยอด 500 เป็น 600", { total: 60000 }],
    ["แก้ยอดจาก 500 เป็น 600", { total: 60000 }],
    ["แก้วันที่ 24/12", { docDate: "2026-12-24" }],
    ["แก้ วันที่ 24/12", { docDate: "2026-12-24" }],
    ["จาก 7-11", { vendorName: "7-11" }],
    ["จาก คุณสมชาย", { vendorName: "คุณสมชาย" }],
    ["ร้าน แม็คโคร สาขาบางนา", { vendorName: "แม็คโคร สาขาบางนา" }],
    ["ชื่อร้าน เจ๊หมวย", { vendorName: "เจ๊หมวย" }],
    ["รายละเอียด ผักกาด", { description: "ผักกาด" }],
    ["หมวด ขนส่ง", { category: "ขนส่ง" }],
    ["เลขที่ INV-001", { docNumber: "INV-001" }],
    ["เลขที่ใบกำกับ INV-001", { docNumber: "INV-001" }],
    ["จ่ายแล้ว", { paid: true }],
    ["ยังไม่ได้จ่าย", { paid: false }],
    ["ยังไม่จ่าย", { paid: false }],
    ["รายรับ", { direction: "income" }],
    ["เงินออก", { direction: "expense" }],
    ["วันที่ 24/12/69", { docDate: "2026-12-24" }],
    ["วันที่ 24 ธ.ค. 2569", { docDate: "2026-12-24" }],
    ["วันที่ 24/12", { docDate: "2026-12-24" }],
    ["วันที่ 24 ธ.ค.", { docDate: "2026-12-24" }],
    // The next one is still to come, so it was last year's.
    ["วันที่ 30/12", { docDate: "2025-12-30" }],
    ["วันที่ เมื่อวาน", { docDate: "2026-12-25" }],
    ["วันที่ วันนี้", { docDate: "2026-12-26" }],
    ["วันที่ 24", { docDate: "2026-12-24" }],
    ["วันที่ 30", { docDate: "2026-11-30" }],
  ])("%s", (text, expected) => {
    expect(change(text)).toEqual(expected);
  });

  test.each([
    ["ครบกำหนด 15/1", "2027-01-15"],
    ["ครบกำหนดจ่าย 15 ม.ค.", "2027-01-15"],
    ["กำหนดชำระ: 15/1/70", "2027-01-15"],
    ["ครบกำหนดวันที่ 5", "2027-01-05"],
    ["จ่ายภายใน 7 วัน", "2027-01-02"],
    ["ครบกำหนดพรุ่งนี้", "2026-12-27"],
    ["ครบกำหนด มะรืนนี้", "2026-12-28"],
    ["ครบกำหนดสิ้นเดือน", "2026-12-31"],
    // It is over already, but not for long.
    ["ครบกำหนด 20/12", "2026-12-20"],
    ["ครบกำหนด 1/11", "2027-11-01"],
    ["ครบกำหนด 29/2/71", "2028-02-29"],
  ])("%s means that it is not paid until then", (text, dueDate) => {
    expect(change(text)).toEqual({ dueDate, paid: false });
  });

  test("the day can be taken away again", () => {
    expect(change("ครบกำหนด ไม่มี")).toEqual({ dueDate: null });
  });

  test("can have several lines", () => {
    expect(change("ยอด 100\nร้าน เจ๊หมวย\n\nวันที่ 1/12")).toEqual({
      total: 10000,
      vendorName: "เจ๊หมวย",
      docDate: "2026-12-01",
    });
  });
});

test.each([
  ["ลบ", "delete"],
  ["ลบรายการนี้", "delete"],
  ["ลบ บิล", "delete"],
  ["ถูกต้อง", "confirm"],
  ["ถูกแล้ว", "confirm"],
  ["โอเค", "confirm"],
])("%s is %s", (text, kind) => {
  expect(change(text)).toBe(kind);
});

test.each([
  "",
  "ยอด",
  "ยอด เยอะมาก",
  "ยอด 0",
  "ยอด -5",
  "ยอด 100 ร้าน แม็คโคร",
  "ร้าน เจ๊หมวย ยอด 500",
  "ร้าน เจ๊หมวย 24/12 หมวด ขนส่ง",
  "วันที่ 24/12/69 ยอด 500",
  "วันที่ 24 ธ.ค. 2569 ยอด 500",
  "0812345678",
  "ยอด 0812345678",
  "1234567890",
  "ยอด 500 เป็น",
  "ร้าน",
  "วันที่ 31/2",
  "วันที่ 32",
  "ครบกำหนด",
  "ครบกำหนด เร็วๆ นี้",
  "ครบกำหนด 31/2",
  "ครบกำหนด 32",
  "ครบกำหนด 15/1 ยอด 500",
  "ผิดนะ",
  "ยอด 100\nอะไรก็ไม่รู้",
  "ร้านนี้อร่อย",
  "กาแฟ 65",
])("%j is not understood, so nothing changes", (text) => {
  expect(change(text)).toBe("unknown");
});

test("a very long value is cut to what a card can show", () => {
  expect(change(`ร้าน ${"ก".repeat(500)}`)).toEqual({ vendorName: "ก".repeat(200) });
});
