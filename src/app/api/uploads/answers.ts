import type { NextRequest } from "next/server";
import { isFromOurSite } from "@/app/api/auth/same-site";
import { whyNot } from "@/app/app/may-not-add";
import type { Actor } from "@/auth/actor";
import { currentActor } from "@/auth/current";
import { MAX_FILE_MB, MAX_PDF_PAGES } from "@/entries/allowance";
import type { EntryView } from "@/entries/entry";
import { type Limits, USELESS_PER_DAY } from "@/entries/limits";
import type { NotSaved } from "@/entries/take-bill";
import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { addMonths, formatThaiMonth, todayInBangkok } from "@/lib/thai-date";

/** What the page of an upload shows of an entry. */
export interface UploadedEntry {
  id: string;
  title: string;
  direction: EntryView["direction"];
  /** "1,284.00", or null when nobody could read it. */
  amount: string | null;
  /** The first thing to look at, or null. */
  check: string | null;
}
export type Begun = { uploadTo: string; mediaType: string } | UploadProblem;
export type Finished = { entry: UploadedEntry; duplicateOf: UploadedEntry | null } | UploadProblem;
export interface UploadProblem {
  problem: string;
  /** Whether sending the same file again can help. */
  again: boolean;
  /** Only after logging in anew. */
  login?: true;
}

export const CUT_OFF = "ไฟล์มาไม่ครบ กรุณาส่งอีกครั้ง";

export const NOT_SAVED: Record<NotSaved, string> = {
  not_financial: "ไม่ใช่บิลหรือสลิป จึงไม่ได้บันทึก",
  multiple_documents: "มีบิลหลายใบในไฟล์เดียว จึงไม่ได้บันทึก กรุณาแยกทีละใบแล้วส่งใหม่",
  too_large: `ใหญ่เกินไป รับได้ไม่เกิน ${MAX_FILE_MB} MB`,
  unsupported_type: "รับเฉพาะรูป (JPG, PNG, WebP, HEIC) และ PDF",
  unreadable_file: "เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสีย กรุณาเลือกไฟล์ใหม่",
  pdf_too_long: `PDF ยาวเกิน ${MAX_PDF_PAGES} หน้า กรุณาส่งเฉพาะหน้าที่เป็นบิล`,
  pdf_encrypted: "PDF นี้มีรหัสผ่าน จึงอ่านไม่ได้ กรุณาส่งไฟล์ที่ไม่ล็อก",
};

export function limitText({ reached, quota }: Limits): string {
  if (reached === "useless") {
    return `วันนี้มีไฟล์ที่บันทึกไม่ได้ครบ ${USELESS_PER_DAY} ไฟล์ จึงหยุดอ่านถึงเที่ยงคืน ระหว่างนี้พิมพ์เองได้`;
  }
  if (reached === "budget") return "ตอนนี้ระบบหยุดอ่านบิลชั่วคราว จึงยังไม่ได้บันทึก ลองส่งใหม่พรุ่งนี้ ระหว่างนี้พิมพ์เองได้";
  const next = formatThaiMonth(addMonths(todayInBangkok().slice(0, 7), 1));
  return `เดือนนี้อ่านบิลครบ ${quota} ใบแล้ว เริ่มใหม่วันที่ 1 ${next} ระหว่างนี้พิมพ์เองได้`;
}

export const uploaded = (entry: EntryView): UploadedEntry => ({
  id: entry.id,
  title: entry.vendorName ?? entry.description,
  direction: entry.direction,
  amount: entry.total === null ? null : formatBaht(entry.total),
  check: entry.doubts.length > 0 ? doubtText(entry.doubts[0], entry) : null,
});

export const problem = (text: string, { status = 200, again = false, login }: Partial<UploadProblem> & { status?: number } = {}) =>
  Response.json({ problem: text, again, login } satisfies UploadProblem, { status });

/** Whoever may add bills, or the answer for everybody else. */
export async function whoAdds(request: NextRequest): Promise<Actor | Response> {
  if (!isFromOurSite(request)) return problem("กรุณาเปิดหน้านี้ใหม่", { status: 403 });
  const actor = await currentActor();
  if (!actor) return problem("ออกจากระบบไปแล้ว จึงยังไม่ได้ส่ง", { again: true, login: true, status: 401 });
  const refused = whyNot(actor);
  return refused ? problem(refused, { status: 403 }) : actor;
}
