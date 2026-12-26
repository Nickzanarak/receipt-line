import { describe, expect, test } from "vitest";
import { parseNote } from "@/chat/parse-note";

const items = (text: string) => {
  const parsed = parseNote(text);
  return parsed.kind === "items"
    ? parsed.items.map(({ description, total, direction, daysAgo }) => [
        description,
        total / 100,
        direction,
        ...(daysAgo ? [daysAgo] : []),
      ])
    : parsed.kind;
};

describe("one entry", () => {
  test.each([
    ["กาแฟ 65", ["กาแฟ", 65, "expense"]],
    ["  กาแฟ   65  ", ["กาแฟ", 65, "expense"]],
    ["กาแฟ65", ["กาแฟ", 65, "expense"]],
    ["กาแฟ ๖๕", ["กาแฟ", 65, "expense"]],
    ["65 กาแฟ", ["กาแฟ", 65, "expense"]],
    ["กาแฟ 65 บาท", ["กาแฟ", 65, "expense"]],
    ["กาแฟ 65บาท", ["กาแฟ", 65, "expense"]],
    ["กาแฟ ฿65", ["กาแฟ", 65, "expense"]],
    ["กาแฟ 65.-", ["กาแฟ", 65, "expense"]],
    ["ค่าเช่า 12,500.50", ["ค่าเช่า", 12500.5, "expense"]],
    ["น้ำมัน 95 500", ["น้ำมัน 95", 500, "expense"]],
    ["กาแฟ 2 แก้ว 130", ["กาแฟ 2 แก้ว", 130, "expense"]],
    ["2 แก้ว 130", ["2 แก้ว", 130, "expense"]],
    ["กระดาษ A4 120", ["กระดาษ A4", 120, "expense"]],
    ["ขาย กาแฟ 120", ["กาแฟ", 120, "income"]],
    ["รับ ค่าบริการ 5000", ["ค่าบริการ", 5000, "income"]],
    ["รายรับ ค่าสอน 800", ["ค่าสอน", 800, "income"]],
    ["ขาย 500", ["ขาย", 500, "income"]],
    ["ค่ารถไปรับ ลูกค้า 200", ["ค่ารถไปรับ ลูกค้า", 200, "expense"]],
    ["เมื่อวาน กาแฟ 65", ["กาแฟ", 65, "expense", 1]],
    ["กาแฟ 65 เมื่อวาน", ["กาแฟ", 65, "expense", 1]],
    ["เมื่อวานซืน กาแฟ 65", ["กาแฟ", 65, "expense", 2]],
    ["ลูกอม 0.50", ["ลูกอม", 0.5, "expense"]],
  ])("%s", (text, item) => {
    expect(items(text)).toEqual([item]);
  });
});

test("several entries are split at + and at line ends", () => {
  expect(items("กาแฟ 65 + แท็กซี่ 200\nขาย เค้ก 90")).toEqual([
    ["กาแฟ", 65, "expense"],
    ["แท็กซี่", 200, "expense"],
    ["เค้ก", 90, "income"],
  ]);
  expect(items("ก 1+ข 2+ค 3+ง 4+จ 5")).toHaveLength(5);
  expect(items("ก 1+ข 2+ค 3+ง 4+จ 5+ฉ 6")).toBe("too_many");
});

describe("nothing is guessed", () => {
  test.each([
    ["65", "only_amount"],
    ["65 บาท", "only_amount"],
    ["กาแฟ", "only_name"],
    ["กาแฟ 0", "only_name"],
    ["กาแฟ -5", "only_name"],
    ["สวัสดี", "other"],
    ["สวัสดีครับ", "other"],
    ["ขอบคุณค่ะ", "other"],
    ["ใช้งานยังไง", "other"],
    ["ส่งบิลได้ไหม?", "other"],
    ["👍", "other"],
    ["", "other"],
  ])("%j is %s", (text, kind) => {
    expect(parseNote(text).kind).toBe(kind);
  });

  test.each([
    "โทร 0812345678",
    "081-234-5678",
    "โอน 1234567890",
    "กาแฟ 65 ร้านอเมซอน",
    "ขายกาแฟ 120",
    "รับประทานอาหาร 200",
    "กาแฟ 65 + 200",
    "ประชุม 10:30",
    "กาแฟ 24/12 65",
    "วันที่ 24 กาแฟ 65",
    "ค่าของ 1.5k",
    "น้ำ 12,34",
  ])("%s needs somebody who understands more", (text) => {
    expect(parseNote(text).kind).toBe("unclear");
  });

  test("a long story is not an entry", () => {
    expect(parseNote("ก".repeat(300)).kind).toBe("other");
    expect(parseNote(`${"ก".repeat(300)} 65`).kind).toBe("unclear");
  });
});
