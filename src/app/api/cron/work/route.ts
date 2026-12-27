import { createHash, timingSafeEqual } from "node:crypto";
import { forgetOld } from "@/chat/queue";
import { workNow } from "@/chat/run";
import { getDb } from "@/db/client";
import { housekeeping } from "@/entries/purge";
import { billFiles } from "@/storage/bill-files";

export const maxDuration = 300;

/** Called by a timer: takes up what is still waiting, and deletes what is due. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !isSame(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return new Response(null, { status: 401 });
  }
  await forgetOld(getDb());
  const work = await workNow();
  return Response.json({ ...work, ...(await housekeeping({ db: getDb(), files: billFiles() })) });
}

function isSame(a: string, b: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}
