import { type NoteReader, noteReader } from "@/bill/note-reader";
import { costUsd } from "@/bill/pricing";
import { readBill } from "@/bill/read-bill";
import { billReader, createAi } from "@/bill/readers";
import type { AskAi, BillReader } from "@/bill/types";
import { createLineChannel } from "@/channels/line/channel";
import { lineBot } from "@/channels/line/settings";
import { type ChatDeps, createHandle } from "@/chat/handle";
import { type ChatChannel, type Handle, work } from "@/chat/work";
import { getDb } from "@/db/client";
import type { Env } from "@/lib/env";
import { remind } from "@/reminders/remind";
import { alertOwner } from "@/service/alerts";
import { billFiles } from "@/storage/bill-files";

// Puts the bot together with the real LINE, AI, storage and database.

const NOTE_TIMEOUT_MS = 15_000;

/** Kept between requests, together with the access token for LINE. */
let bot: { channel: ChatChannel; handle: Handle } | null = null;

/** Works through these events and whatever else is waiting. */
export async function workNow(ids: string[] = []) {
  const settings = lineBot();
  if (!settings) return { done: 0, later: 0, failed: 0 };
  bot ??= create(createLineChannel(settings, webLink(process.env)));
  const counts = await work({ db: getDb(), ...bot }, ids);
  await alertOwner({ db: getDb(), channel: bot.channel });
  return counts;
}

/** The same alert after work that did not come through the chat. */
export async function alertNow(): Promise<void> {
  const settings = lineBot();
  if (!settings) return;
  bot ??= create(createLineChannel(settings, webLink(process.env)));
  await alertOwner({ db: getDb(), channel: bot.channel });
}

/** What is due today: entries of every month, and what we tell people by ourselves. */
export async function remindNow() {
  const settings = lineBot();
  if (!settings) return { made: 0, told: 0, failed: 0 };
  bot ??= create(createLineChannel(settings, webLink(process.env)));
  return remind({ db: getDb(), channel: bot.channel, webLink: webLink(process.env) });
}

function create(channel: ChatChannel) {
  const deps: ChatDeps = {
    db: getDb(),
    channel,
    files: billFiles(),
    readBill: readerFrom(process.env),
    readNote: noteReaderFrom(process.env),
    webLink: webLink(process.env),
  };
  return { channel, handle: createHandle(deps) };
}

/** Wrong settings are like an outage: the bills wait until somebody corrects them. */
export function readerFrom(env: Env): ChatDeps["readBill"] {
  let reader: BillReader | null = null;
  return async (bytes, ctx) => {
    try {
      reader ??= billReader(aiFrom(env));
    } catch (error) {
      const detail = error instanceof Error ? error.message : null;
      return { ok: false, reason: "ai_unavailable", usage: null, detail };
    }
    return readBill(bytes, ctx, reader);
  };
}

/** Typing goes on without the AI, so nobody waits for it as long as for a bill. */
export function noteReaderFrom(env: Env): ChatDeps["readNote"] {
  let reader: NoteReader | null = null;
  return async (text, ctx) => {
    reader ??= noteReader(aiFrom(env, NOTE_TIMEOUT_MS));
    return reader.read(text, ctx);
  };
}

function aiFrom(env: Env, timeoutMs?: number): AskAi {
  // Every call is noted with its price, so a model without one must not start.
  costUsd({ model: env.BILL_MODEL ?? "", inputTokens: 0, outputTokens: 0, ms: 0 });
  return createAi({ env, timeoutMs });
}

/** The page logs people in on the way, see src/app/(auth)/line/page.tsx. */
export function webLink(env: Env): ChatDeps["webLink"] {
  const liffId = env.NEXT_PUBLIC_LIFF_ID;
  const base = liffId ? `https://liff.line.me/${liffId}` : "http://localhost:3000/line";
  return (path) => `${base}?next=${encodeURIComponent(path)}`;
}
