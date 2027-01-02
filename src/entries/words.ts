import type { Doubt } from "@/bill/check-bill";
import type { EntryView } from "@/entries/entry";
import { daysBetween, formatThaiDate, type IsoDate } from "@/lib/thai-date";

const FIELDS: Record<Doubt["field"], string> = {
  total: "ยอดเงิน",
  docDate: "วันที่",
  vendorName: "ชื่อร้าน",
  vendorTaxId: "เลขผู้เสียภาษีผู้ขาย",
  branch: "สาขา",
  docNumber: "เลขที่เอกสาร",
  subtotal: "ยอดก่อนภาษี",
  discount: "ส่วนลด",
  vat: "VAT",
  wht: "หัก ณ ที่จ่าย",
  otherCharges: "ค่าบริการหรือค่าส่ง",
  untaxed: "ยอดที่ไม่เสียภาษี",
  slipRef: "เลขอ้างอิงสลิป",
  payerName: "ผู้โอน",
  payeeName: "ผู้รับโอน",
  direction: "เงินเข้าหรือเงินออก",
  currency: "สกุลเงิน",
};

/** What a document is called. */
export const KIND_NAMES: Record<NonNullable<EntryView["kind"]>, string> = {
  receipt: "ใบเสร็จ",
  tax_invoice: "ใบกำกับภาษี",
  short_tax_invoice: "ใบกำกับภาษีอย่างย่อ",
  transfer_slip: "สลิปโอนเงิน",
  cash_bill: "บิลเงินสด",
  invoice: "ใบแจ้งหนี้",
  credit_note: "ใบลดหนี้",
  other: "เอกสารอื่น",
};

const REASONS: Record<Doubt["why"], string> = {
  unclear: "อ่านไม่ชัด",
  missing: "ไม่พบบนบิล",
  sum_mismatch: "บวกแล้วไม่ตรงกับตัวเลขอื่นบนบิล",
  future_date: "อยู่ในอนาคต",
  old_date: "เก่ากว่า 1 ปี",
  bad_tax_id: "ไม่ถูกต้อง",
  own_tax_id: "บนบิลเป็นเลขของคุณเอง",
  not_positive: "เป็นศูนย์หรือติดลบ",
  negative: "ติดลบ จึงเว้นว่างไว้",
  too_large: "มากกว่า 7% ของยอด",
  foreign_currency: "เป็นเงินต่างประเทศ",
  unsure_direction: "ไม่แน่ใจ",
  refund: "เป็นการคืนเงิน",
  unknown_kind: "ไม่รู้ชนิดเอกสาร",
};
export const DOUBT_REASONS = Object.keys(REASONS) as Doubt["why"][];

/** What a person should look at, in one short line. */
export function doubtText(
  { field, why }: Doubt,
  entry: Pick<EntryView, "currency" | "originalTotalText">,
): string {
  if (why === "foreign_currency") {
    const printed = [entry.originalTotalText, entry.currency].filter(Boolean).join(" ");
    return `เป็นเงินต่างประเทศ (${printed}) ช่วยบอกยอดเป็นบาท`;
  }
  if (why === "unsure_direction") return "ไม่แน่ใจว่าเป็นเงินเข้าหรือเงินออก";
  if (why === "refund") return "เป็นใบลดหนี้หรือการคืนเงิน ช่วยดูว่าเงินเข้าหรือเงินออก";
  if (why === "unknown_kind") return "ไม่แน่ใจว่าเป็นเอกสารชนิดไหน ช่วยดูว่าเงินเข้าหรือเงินออก";
  if (why === "missing" && field === "total") return "อ่านยอดเงินไม่ได้";
  if (why === "missing" && field === "docDate") return "ไม่พบวันที่ ใช้วันที่ส่งบิลไปก่อน";
  return `${FIELDS[field]} ${REASONS[why]}`;
}

/** How near the day is on which it has to be paid, such as "พรุ่งนี้ครบกำหนดจ่าย". Null when that is settled or not known. */
export function dueText({ dueDate, paid, direction }: Pick<EntryView, "dueDate" | "paid" | "direction">, today: IsoDate): string | null {
  if (!dueDate || paid) return null;
  const what = direction === "income" ? "กำหนดรับเงิน" : "กำหนดจ่าย";
  const days = daysBetween(today, dueDate);
  if (days < 0) return `เลย${what}มา ${-days} วัน`;
  if (days < 2) return `${days === 0 ? "วันนี้" : "พรุ่งนี้"}ครบ${what}`;
  return `ครบ${what} ${formatThaiDate(dueDate)}`;
}
