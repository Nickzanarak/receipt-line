import { forgetOld } from "@/chat/queue";
import { workNow } from "@/chat/run";
import { getDb } from "@/db/client";
import { housekeeping } from "@/entries/purge";
import { isTimer } from "@/lib/is-timer";
import { billFiles } from "@/storage/bill-files";

export const maxDuration = 300;

/** Called by a timer: takes up what is still waiting, and deletes what is due. */
export async function GET(request: Request) {
  if (!isTimer(request)) return new Response(null, { status: 401 });
  await forgetOld(getDb());
  const work = await workNow();
  return Response.json({ ...work, ...(await housekeeping({ db: getDb(), files: billFiles() })) });
}
