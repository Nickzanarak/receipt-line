import { eq, sql } from "drizzle-orm";
import { claim, finish, type Finished, type Job, pack } from "@/chat/queue";
import { SAY } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { channelMessages, transactions } from "@/db/schema";
import { type Db, withScope } from "@/db/scope";
import { logError } from "@/lib/log";
import { stableId } from "@/lib/stable-id";

const MAX_ATTEMPTS = 3;
/** Minutes to wait after the first and after the second attempt. */
const WAIT = [1, 10];
/** Pictures need memory, so only a few at a time. */
const LANES = 3;
/** Leaves the last message time to finish before the server stops us. */
const START_NOTHING_AFTER_MS = 100_000;
/** LINE promises one minute for a free answer. */
const FREE_ANSWER_MS = 50_000;
const MOST_ANSWERS = 5;

/** Where answers went. `messageId` lets a later reply to that message find the entry. */
export type Delivery =
  | { sent: { messageId: string; entryId: string | null }[] }
  | "quota_used_up";

/** What we need from a chat app. */
export interface ChatChannel {
  /** Shows that we are working on it. Never throws: nobody misses it. */
  busy(sender: string): Promise<void>;
  /** "gone" was taken back by its sender. "not_found" cannot be had for another reason. */
  download(messageId: string): Promise<Uint8Array | "gone" | "not_found" | "too_large">;
  /** Sends the same answers under the same key only once. Throws when it could not. */
  deliver(
    to: { sender: string; replyToken: string | null },
    answers: Answer[],
    key: string,
  ): Promise<Delivery>;
}

export interface Reply {
  answers: Answer[];
  /** Null while we do not know the person. */
  businessId: string | null;
}
export type Handle = (incoming: Incoming, options: { lastTry: boolean }) => Promise<Reply>;

/** Something is out of order that will work again. `tell` goes to the person once. */
export class TryLater extends Error {
  override name = "TryLater";
  constructor(
    readonly reason: string,
    readonly tell: Answer[] = [],
  ) {
    super(reason);
  }
}

export interface WorkDeps {
  db: Db;
  channel: ChatChannel;
  handle: Handle;
}
type Outcome = Finished["status"];

/** Works through these events and then through older ones that are due. */
export async function work(deps: WorkDeps, ids: string[] = []): Promise<Record<Outcome, number>> {
  const counts = { done: 0, later: 0, failed: 0 };
  const startedAt = Date.now();
  const lane = async () => {
    while (Date.now() - startedAt < START_NOTHING_AFTER_MS) {
      const job = (await claim(deps.db, ids)) ?? (await claim(deps.db));
      if (!job) return;
      try {
        counts[await workOn(deps, job)]++;
      } catch (error) {
        // Even noting the result failed. The lock runs out and frees the event.
        logError("could not finish an incoming message", error);
      }
    }
  };
  await Promise.all(Array.from({ length: LANES }, lane));
  return counts;
}

async function workOn(deps: WorkDeps, job: Job): Promise<Outcome> {
  const end = async (result: Finished) => {
    await finish(deps.db, job, result);
    return result.status;
  };
  const later = (error: string): Finished => ({
    status: "later",
    error,
    minutes: WAIT[job.attempts - 1] ?? WAIT[1],
  });
  const giveUp = async (error: string) => {
    // A message that was taken back needs no apology.
    let undelivered = job.incoming.kind === "unsent" ? [] : [SAY.gaveUp];
    if (undelivered.length > 0) {
      try {
        undelivered = await pack(deps.db, job, undelivered, { most: MOST_ANSWERS });
        undelivered = await deliver(deps, job, undelivered);
      } catch (error) {
        logError("could not say that it did not work", error);
      }
    }
    return end({ status: "failed", error, undelivered });
  };
  // Every worker that took it is gone, so this message may be what kills them.
  if (job.attempts > MAX_ATTEMPTS) {
    return job.outbox ? end({ status: "done", undelivered: job.outbox }) : giveUp("worker_died");
  }
  const lastTry = job.attempts === MAX_ATTEMPTS;

  let businessId = job.businessId ?? undefined;
  let answers = job.outbox;
  if (!answers) {
    try {
      const reply = await deps.handle(job.incoming, { lastTry });
      answers = reply.answers;
      businessId = reply.businessId ?? undefined;
    } catch (error) {
      const isKnown = error instanceof TryLater;
      if (!isKnown) logError("could not handle an incoming message", error);
      const reason = isKnown ? error.reason : nameOf(error);
      if (lastTry) return giveUp(reason);
      if (job.attempts === 1) await notify(deps, job, isKnown ? error.tell : [SAY.outOfOrder]);
      return end(later(reason));
    }
  }
  if (answers.length === 0) return end({ status: "done", businessId });

  try {
    // Kept before it is sent: doing the work twice could undo what the person did since.
    if (!job.outbox) answers = await pack(deps.db, job, answers, { most: MOST_ANSWERS, businessId });
    const undelivered = await deliver(deps, job, answers, businessId);
    return end({ status: "done", businessId, undelivered });
  } catch (error) {
    logError("could not deliver an answer", error);
    if (!lastTry) return end({ ...later(nameOf(error)), businessId });
    return end({ status: "done", businessId, undelivered: answers });
  }
}

/** Says that it takes longer. What waits for this person stays for the answer. */
async function notify({ channel }: WorkDeps, job: Job, answers: Answer[]): Promise<void> {
  if (answers.length === 0 || job.incoming.kind === "unsent") return;
  try {
    await channel.deliver(addressOf(job), answers, stableId(job.id, "notice"));
  } catch (error) {
    logError("could not say that it takes longer", error);
  }
}

/** Returns what has to wait for the next message of this person. */
async function deliver(
  { db, channel }: WorkDeps,
  job: Job,
  answers: Answer[],
  businessId?: string,
): Promise<Answer[]> {
  const delivery = await channel.deliver(addressOf(job), answers, stableId(job.id, "answer"));
  if (delivery === "quota_used_up") return answers;
  if (businessId) await remember(db, job.incoming.channel, businessId, delivery.sent);
  return [];
}

function addressOf({ attempts, incoming: { sender, at, replyToken } }: Job) {
  const isFresh = attempts === 1 && Date.now() - at < FREE_ANSWER_MS;
  return { sender, replyToken: isFresh ? replyToken : null };
}

export async function remember(
  db: Db,
  channel: Incoming["channel"],
  businessId: string,
  sent: { messageId: string; entryId: string | null }[],
) {
  const cards = sent.flatMap(({ messageId, entryId }) => (entryId ? [{ messageId, entryId }] : []));
  if (cards.length === 0) return;
  await withScope(db, { businessId }, async (tx) => {
    for (const { messageId, entryId } of cards) {
      // Not when the entry was deleted for good in the meantime.
      await tx.execute(sql`
        insert into ${channelMessages} (channel, external_id, business_id, transaction_id)
        select ${channel}, ${messageId}, business_id, id from ${transactions}
        where ${eq(transactions.id, entryId)}
        on conflict do nothing`);
    }
  });
}

const nameOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);
