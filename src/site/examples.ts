import type { EntryView } from "@/entries/entry";

// Everything here is invented. examples.test.ts asks the bot whether it understands.

export const NOTES: { type: string; means: string; items: number[]; income?: true; daysAgo?: number }[] = [
  { type: "กาแฟ 65", means: "รายจ่าย 65 บาท", items: [65] },
  { type: "กาแฟ 65 + แท็กซี่ 200", means: "รายจ่ายสองรายการในข้อความเดียว", items: [65, 200] },
  { type: "ขาย เค้ก 90", means: "รายรับ 90 บาท เพราะขึ้นต้นด้วยคำว่า ขาย", items: [90], income: true },
  { type: "เมื่อวาน กาแฟ 65", means: "ลงวันที่เมื่อวาน", items: [65], daysAgo: 1 },
];

export const CHANGES: { type: string; means: string; field: string }[] = [
  { type: "ยอด 1,248", means: "เปลี่ยนยอดเงิน", field: "total" },
  { type: "วันที่ 24/12", means: "เปลี่ยนวันที่", field: "docDate" },
  { type: "ร้าน เจ๊หมวย", means: "เปลี่ยนชื่อร้าน", field: "vendorName" },
  { type: "หมวด ค่าเช่า", means: "ย้ายไปหมวดอื่น", field: "category" },
];

export const MENU_WORDS: { type: string; means: string }[] = [
  { type: "สรุป", means: "เงินเข้า เงินออก และคงเหลือของเดือนนี้" },
  { type: "สรุปเดือนที่แล้ว", means: "ยอดของเดือนก่อน" },
  { type: "โควตา", means: "เดือนนี้ยังให้อ่านบิลได้อีกกี่ใบ" },
  { type: "ช่วยเหลือ", means: "วิธีใช้แบบย่อในแชท" },
];

const entry = (id: string, values: Partial<EntryView>): EntryView => ({
  id,
  status: "saved",
  direction: "expense",
  kind: null,
  docDate: "2026-12-24",
  vendorName: null,
  description: "",
  docNumber: null,
  total: null,
  vat: null,
  currency: "THB",
  originalTotalText: null,
  paid: true,
  doubts: [],
  category: "อื่นๆ",
  deleted: false,
  ...values,
});

/** The bill in the chat on the front page. */
export const SAMPLE_BILL = entry("a1b2c3", {
  status: "needs_review",
  kind: "tax_invoice",
  vendorName: "ร้านวัตถุดิบตัวอย่าง",
  description: "เครื่องปรุงและบรรจุภัณฑ์",
  total: 128400,
  vat: 8400,
  category: "วัตถุดิบ/สินค้าเพื่อขาย",
  doubts: [{ field: "docNumber", why: "unclear" }],
});

export const SAMPLE_LIST: EntryView[] = [
  entry("d4", { direction: "income", description: "ขายหน้าร้าน", category: "ขายสินค้า", total: 250000 }),
  SAMPLE_BILL,
  entry("d5", { docDate: "2026-12-23", description: "น้ำแข็ง", category: "วัตถุดิบ/สินค้าเพื่อขาย", total: 8000 }),
  entry("d6", { docDate: "2026-12-22", description: "ค่าส่งของ", category: "ขนส่ง", total: 12000 }),
];
