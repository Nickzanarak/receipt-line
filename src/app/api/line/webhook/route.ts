import { after } from "next/server";
import { z } from "zod";
import { toIncoming } from "@/channels/line/incoming";
import { lineBot } from "@/channels/line/settings";
import { isSignedByLine } from "@/channels/line/signature";
import { receive } from "@/chat/queue";
import { workNow } from "@/chat/run";
import { getDb } from "@/db/client";
import { logError } from "@/lib/log";

/** Reading bills goes on after the answer. */
export const maxDuration = 300;

const Body = z.object({ events: z.array(z.unknown()) });

/** LINE tells us what happened in the chat. Keep it, say so, and only then work on it. */
export async function POST(request: Request) {
  const bot = lineBot();
  if (!bot) return new Response(null, { status: 503 });
  const text = await request.text();
  const signature = request.headers.get("x-line-signature");
  if (!isSignedByLine(text, signature, bot.channelSecret)) return new Response(null, { status: 401 });

  const body = Body.safeParse(parse(text));
  if (!body.success) return new Response(null, { status: 400 });
  try {
    const events = body.data.events.map(toIncoming).filter((event) => event !== null);
    const ids = await receive(getDb(), events);
    if (ids.length > 0) after(() => workNow(ids));
    return new Response(null, { status: 200 });
  } catch (error) {
    // Anything but 200 makes LINE deliver it again.
    logError("could not keep an event of LINE", error);
    return new Response(null, { status: 500 });
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
