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
    ["ค่ารถไปรับของ 200", ["ค่ารถไปรับของ", 200, "expense"]],
    ["ยอดขาย 5000", ["ยอดขาย", 5000, "income"]],
    ["ยอดขาย วันนี้ 5000", ["ยอดขาย", 5000, "income"]],
    ["เงินเดือน 15000", ["เงินเดือน", 15000, "expense"]],
    ["ค่าเช่าห้อง 3500", ["ค่าเช่าห้อง", 3500, "expense"]],
    ["โต๊ะ 1500", ["โต๊ะ", 1500, "expense"]],
    ["ไข่ 2 แผง 240", ["ไข่ 2 แผง", 240, "expense"]],
    ["ไข่ 2แผง 240", ["ไข่ 2แผง", 240, "expense"]],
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
    // Money that came in, said in other words than ours.
    "ยอดขายวันนี้ 5000",
    "วันนี้ขายได้ 3000",
    "เมื่อวานขายได้ 3000",
    "ลูกค้าโอน 500",
    "ลูกค้าจ่าย 500",
    "ได้เงิน 500",
    "ได้รับเงิน 500",
    "โอนเข้า 500",
    "มัดจำจากลูกค้า 1000",
    "เงินคืน 300",
    "คืนของ 300",
    "ยืมพี่แดง 500",
    "กู้ธนาคาร 5000",
    "ขาย เค้ก 90 + ชา 40",
    "ขาย เค้ก 90\nชา 40",
    // More than one number that can be the price.
    "กาแฟ 65 ชา 40",
    "กาแฟ 65 บาท ชา 40 บาท",
    "กาแฟ 65 ข้าว 50 น้ำ 10",
    "เติมน้ำมัน 500 เลขไมล์ 45200",
    "ซื้อของ 500 ทอน 120",
    "กาแฟ 65 โต๊ะ 5",
    "กาแฟ 65 - 10",
    "กาแฟ 65 24",
    // A number that is none.
    "ค่าเช่าเดือน 12",
    "ค่าเช่า ธ.ค. 2569",
    "ค่าเช่า ธันวาคม 2569",
    "ค่าเน็ต 599 เดือน 12",
    "ค่าเช่า ห้อง 5",
    "2 แก้ว กาแฟ",
    "ล้างรถ กข1234",
    "ค่าห้อง ชั้น3",
    // A day that is not today.
    "เมื่อวานกาแฟ 65",
    "24 ธ.ค. กาแฟ 65",
    "วันศุกร์ กาแฟ 65",
    "พรุ่งนี้ ค่าเช่า 5000",
    "โทร 0812345678",
    "081-234-5678",
    "โอน 1234567890",
    "กาแฟ 65 ร้านอเมซอน",
    "เมล็ด 5 พันธุ์ 200",
    "ขายกาแฟ 120",
    "รับประทานอาหาร 200",
    "กาแฟ 65 + 200",
    "ประชุม 10:30",
    "กาแฟ 24/12 65",
    "วันที่ 24 กาแฟ 65",
    "น้ำ 12,34",
  ])("%s needs somebody who understands more", (text) => {
    expect(parseNote(text).kind).toBe("unclear");
  });

  test.each(["ค่าเช่า 5 พัน", "2 หมื่น ค่าเช่า", "ค่าของ 1.5k", "ดอกไม้ 2 ร้อย"])("%s: ask for the digits", (text) => {
    expect(parseNote(text).kind).toBe("in_words");
  });

  test.each(["ข้าวกล่อง 50 x 3", "ข้าวกล่อง 50 จำนวน 3", "ขาย เค้ก 90 จำนวน 2", "ปูน 10 ถุง ถุงละ 150", "กาแฟ 65 + ชา 2x40"])(
    "%s: ask for the whole amount instead of calculating",
    (text) => {
      expect(parseNote(text).kind).toBe("price_each");
    },
  );

  test.each([
    ["ยังไม่จ่าย ค่าของ 500", "ค่าของ"],
    ["ค่าของ 500 ค้างจ่าย", "ค่าของ"],
    ["ค้างชำระ ค่าน้ำแข็ง 120", "ค่าน้ำแข็ง"],
  ])("%s: is not paid yet", (text, description) => {
    expect(parseNote(text)).toMatchObject({ kind: "items", items: [{ description, paid: false }] });
  });

  test("a long story is not an entry", () => {
    expect(parseNote("ก".repeat(300)).kind).toBe("other");
    expect(parseNote(`${"ก".repeat(300)} 65`).kind).toBe("unclear");
  });
});
