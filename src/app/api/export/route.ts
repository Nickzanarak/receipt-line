import type { NextRequest } from "next/server";
import { type Actor, findActor } from "@/auth/actor";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { type DateRange, entriesBetween } from "@/entries/entry";
import { entriesWorkbook } from "@/export/entries-workbook";
import { everythingZip } from "@/export/everything-zip";
import { MOST_ENTRIES } from "@/export/range";
import { openTicket } from "@/export/ticket";
import { formatThaiDate, todayInBangkok } from "@/lib/thai-date";
import { billFiles } from "@/storage/bill-files";

/** A ZIP with many bills takes a while to send. */
export const maxDuration = 300;

const HEADERS = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const TOO_OLD = "ลิงก์โหลดไฟล์นี้หมดอายุแล้ว กรุณากลับไปที่หน้าเดิมแล้วกดโหลดใหม่";

/** The file that a ticket stands for. Works without a login, see src/export/ticket.ts. */
export async function GET(request: NextRequest) {
  const ticket = await openTicket(request.nextUrl.searchParams.get("ticket") ?? "");
  const actor = ticket && (await findActor(getDb(), ticket.userId));
  if (!actor) return hint(401);
  const { what } = ticket;
  return what.file === "excel" ? excel(actor, what, request.nextUrl.origin) : everything(actor, what.part);
}

async function excel({ userId, businessId }: Actor, { from, to }: DateRange, origin: string): Promise<Response> {
  const entries = await withScope(getDb(), { userId }, (tx) => entriesBetween(tx, businessId, { from, to }, MOST_ENTRIES));
  const file = await entriesWorkbook(entries, { from, to }, ({ id }) => new URL(`/app/entries/${id}`, origin).href);
  return download(
    new Uint8Array(file),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    { plain: `entries-${from}-${to}.xlsx`, thai: `รายรับรายจ่าย ${formatThaiDate(from)} - ${formatThaiDate(to)}.xlsx` },
  );
}

async function everything(actor: Actor, part: number): Promise<Response> {
  const zip = await everythingZip({ db: getDb(), files: billFiles() }, actor, part);
  if (!zip) return hint(404);
  const today = todayInBangkok();
  const [plain, thai] = part === 1 ? ["", ""] : [`-${part}`, ` ส่วนที่ ${part}`];
  return download(zip, "application/zip", {
    plain: `everything-${today}${plain}.zip`,
    thai: `ข้อมูลทั้งหมด ${formatThaiDate(today)}${thai}.zip`,
  });
}

const download = (body: BodyInit, type: string, name: { plain: string; thai: string }) =>
  new Response(body, {
    headers: {
      ...HEADERS,
      "content-type": type,
      "content-disposition": `attachment; filename="${name.plain}"; filename*=UTF-8''${encodeURIComponent(name.thai)}`,
    },
  });

const hint = (status: number) =>
  new Response(TOO_OLD, { status, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8" } });
