import type { NextRequest } from "next/server";
import { findActor } from "@/auth/actor";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { entriesBetween } from "@/entries/entry";
import { entriesWorkbook } from "@/export/entries-workbook";
import { MOST_ENTRIES } from "@/export/range";
import { openTicket } from "@/export/ticket";
import { formatThaiDate } from "@/lib/thai-date";

const HEADERS = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const TOO_OLD = "ลิงก์โหลดไฟล์นี้หมดอายุแล้ว กรุณากลับไปที่หน้าโหลดเป็น Excel แล้วกดโหลดใหม่";

/** The file that a ticket stands for. Works without a login, see src/export/ticket.ts. */
export async function GET(request: NextRequest) {
  const ticket = await openTicket(request.nextUrl.searchParams.get("ticket") ?? "");
  const actor = ticket && (await findActor(getDb(), ticket.userId));
  if (!actor) {
    return new Response(TOO_OLD, { status: 401, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8" } });
  }
  const { from, to } = ticket.what;
  const { userId, businessId } = actor;
  const entries = await withScope(getDb(), { userId }, (tx) => entriesBetween(tx, businessId, { from, to }, MOST_ENTRIES));
  const linkTo = (id: string) => new URL(`/app/entries/${id}`, request.nextUrl.origin).href;
  const file = await entriesWorkbook(entries, { from, to }, linkTo);
  const name = encodeURIComponent(`รายรับรายจ่าย ${formatThaiDate(from)} - ${formatThaiDate(to)}.xlsx`);
  return new Response(new Uint8Array(file), {
    headers: {
      ...HEADERS,
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="entries-${from}-${to}.xlsx"; filename*=UTF-8''${name}`,
    },
  });
}
