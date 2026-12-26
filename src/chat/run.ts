import { costUsd } from "@/bill/pricing";
import { readBill } from "@/bill/read-bill";
import { createBillReader } from "@/bill/readers";
import type { BillReader } from "@/bill/types";
import { createLineChannel } from "@/channels/line/channel";
import { lineBot } from "@/channels/line/settings";
import { type ChatDeps, createHandle } from "@/chat/handle";
import { type ChatChannel, type Handle, work } from "@/chat/work";
import { getDb } from "@/db/client";
import type { Env } from "@/lib/env";
import { billFiles } from "@/storage/bill-files";

// Puts the bot together with the real LINE, AI, storage and database.

let bot: { channel: ChatChannel; handle: Handle } | null = null;

/** Works through these events and whatever else is waiting. */
export async function workNow(ids: string[] = []) {
  const settings = lineBot();
  if (!settings) return { done: 0, later: 0, failed: 0 };
  // Kept between requests, together with the access token for LINE.
  bot ??= create(createLineChannel(settings));
  return work({ db: getDb(), ...bot }, ids);
}

function create(channel: ChatChannel) {
  const deps: ChatDeps = {
    db: getDb(),
    channel,
    files: billFiles(),
    readBill: readerFrom(process.env),
    webLink: webLink(process.env),
  };
  return { channel, handle: createHandle(deps) };
}

/** Wrong settings are like an outage: the bills wait until somebody corrects them. */
export function readerFrom(env: Env): ChatDeps["readBill"] {
  let reader: BillReader | null = null;
  return async (bytes, ctx) => {
    try {
      // Every call is noted with its price, so a model without one must not start.
      costUsd({ model: env.BILL_MODEL ?? "", inputTokens: 0, outputTokens: 0, ms: 0 });
      reader ??= createBillReader({ env });
    } catch (error) {
      const detail = error instanceof Error ? error.message : null;
      return { ok: false, reason: "ai_unavailable", usage: null, detail };
    }
    return readBill(bytes, ctx, reader);
  };
}

/** The page logs people in on the way, see src/app/(auth)/line/page.tsx. */
export function webLink(env: Env): ChatDeps["webLink"] {
  const liffId = env.NEXT_PUBLIC_LIFF_ID;
  const base = liffId ? `https://liff.line.me/${liffId}` : "http://localhost:3000/line";
  return (path) => `${base}?next=${encodeURIComponent(path)}`;
}
