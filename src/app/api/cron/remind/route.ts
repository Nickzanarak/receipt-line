import { remindNow } from "@/chat/run";
import { isTimer } from "@/lib/is-timer";

export const maxDuration = 300;

/** Called by a timer every morning at eight. Apart from the other one, which works at night. */
export async function GET(request: Request) {
  if (!isTimer(request)) return new Response(null, { status: 401 });
  return Response.json(await remindNow());
}
