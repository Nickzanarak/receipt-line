import type { Actor } from "@/auth/actor";
import { formatThaiDate } from "@/lib/thai-date";

/** Why this account may not add or change something, as `what` says, or null when it may. */
export function whyNot({ suspended, closesOn }: Actor, what = "จึงเพิ่มรายการไม่ได้"): string | null {
  if (closesOn) return `บัญชีนี้ปิดแล้วและจะถูกลบวันที่ ${formatThaiDate(closesOn)} ${what}`;
  return suspended ? `บัญชีนี้ถูกระงับชั่วคราว ${what}` : null;
}
