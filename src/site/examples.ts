import type { BillName } from "@/components/paper";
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

export const WHENS: { type: string; means: string; kind: "due" | "monthly" }[] = [
  { type: "ค่าของ 2400 ครบกำหนด 15/1", means: "จดว่ายังไม่จ่าย แล้วเตือนก่อนถึงวัน 1 วัน", kind: "due" },
  { type: "ค่าเช่า 8000 ทุกวันที่ 5", means: "จดให้ทุกเดือน พอจ่ายแล้วกด จ่ายแล้ว", kind: "monthly" },
  { type: "เงินเดือน 15000 ทุกสิ้นเดือน", means: "วันสุดท้ายของทุกเดือน", kind: "monthly" },
];

export const MENU_WORDS: { type: string; means: string }[] = [
  { type: "สรุป", means: "เงินเข้า เงินออก และคงเหลือของเดือนนี้" },
  { type: "สรุปเดือนที่แล้ว", means: "ยอดของเดือนก่อน" },
  { type: "โควตา", means: "เดือนนี้ยังให้อ่านบิลได้อีกกี่ใบ" },
  { type: "ช่วยเหลือ", means: "วิธีใช้แบบย่อในแชท" },
];

const STOCK = "วัตถุดิบ/สินค้าเพื่อขาย";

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
  dueDate: null,
  doubts: [],
  category: "อื่นๆ",
  deleted: false,
  ...values,
});

/**
 * What the AI of the bot made of the pictures in public/bills, the first time
 * it was asked, on 29 Dec 2026 (gpt-6-luna). Do not correct them: the page says
 * that they are real. Change the prompt or the model, and they have to be read anew.
 */
export const READ_ON = "2026-12-29";
const read = (id: string, values: Partial<EntryView>) => entry(id, { kind: "cash_bill", ...values });
export const READ_BILLS: Record<BillName, EntryView> = {
  pajaew: read("c10", { docDate: "2026-07-10", description: "หมูสด น้ำแข็ง และค่าแรงช่างไฟ", docNumber: "1258", total: 147900, category: STOCK }),
  "pajaew-eggs": read("c01", { docDate: "2026-05-14", description: "ไข่ไก่ 5 แผง", docNumber: "5511", total: 63900, category: STOCK }),
  mhuay: read("c02", { docDate: "2026-04-30", vendorName: "เจ๊หมวยผักสด", description: "ผักรวมและหมูสด 3 กก.", docNumber: "2306", total: 61600, category: STOCK }),
  electrician: read("c06", { docDate: "2026-04-21", vendorName: "ช่างเอก การไฟฟ้า", description: "น้ำแข็ง ค่าแรงช่างไฟ ไข่ไก่", docNumber: "8851", total: 163900, category: "ซ่อมบำรุง" }),
  restaurant: read("r01", { kind: "short_tax_invoice", docDate: "2026-11-15", vendorName: "ครัวริมคลอง", description: "อาหาร", docNumber: "T263279", total: 73563, vat: 4813, category: "อาหารและรับรอง" }),
  stationery: read("s02", { kind: "short_tax_invoice", docDate: "2026-11-14", vendorName: "ร้านเครื่องเขียน ดินสอไม้", description: "ปากกาลูกลื่น น้ำดื่ม กาแฟคั่วบด", docNumber: "R17682354", total: 72700, vat: 4756, category: "อุปกรณ์สำนักงาน" }),
  hardware: read("s04", { kind: "receipt", docDate: "2026-12-22", vendorName: "ร้านวัสดุ ช่างเมฆ", description: "ถุงกระดาษ แก้วพลาสติก ปากกาลูกลื่น", docNumber: "R82269705", total: 51300, category: "อุปกรณ์สำนักงาน" }),
  minimart: read("s05", { kind: "short_tax_invoice", docDate: "2026-11-14", vendorName: "มินิมาร์ท ฟ้าใส", description: "กาแฟคั่วบด นมสด น้ำตาลทราย และกระดาษ A4", docNumber: "R12439805", total: 117000, vat: 2813, category: "อุปกรณ์สำนักงาน" }),
  supplies: read("t01", { kind: "tax_invoice", docDate: "2026-12-09", vendorName: "บริษัท เมฆขาวซัพพลาย จำกัด", description: "กาแฟคั่วบด นมสด และน้ำตาลทราย", docNumber: "IV6987-9636", total: 76880, vat: 5030, category: STOCK }),
  transport: read("t11", { kind: "tax_invoice", docDate: "2026-08-30", vendorName: "หจก. ภูผาขนส่ง", description: "ค่าขนส่งสินค้าและค่าดูแลระบบรายเดือน", docNumber: "IV6934-9502", total: 2069600, vat: 139300, category: "ขนส่ง" }),
};

/** What is typed in the chat on the front page, and what it becomes. */
export const COFFEE = entry("d1", { description: "กาแฟ", total: 6500 });
export const COFFEE_CHANGED = { type: "ยอด 70", entry: { ...COFFEE, total: 7000 } };

/** A month on the web. Bills that were read, and what was typed. */
export const SAMPLE_LIST: { entry: EntryView; bill?: BillName }[] = [
  { entry: entry("d4", { direction: "income", docDate: "2026-11-15", description: "ขายหน้าร้าน", category: "ขายสินค้า", total: 642000 }) },
  { entry: READ_BILLS.restaurant, bill: "restaurant" },
  { entry: READ_BILLS.minimart, bill: "minimart" },
  { entry: READ_BILLS.stationery, bill: "stationery" },
  { entry: entry("d5", { docDate: "2026-11-13", description: "น้ำแข็ง", category: STOCK, total: 8000 }) },
];
