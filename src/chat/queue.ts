import { and, asc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import type { Answer, Incoming } from "@/chat/types";
import { inboundEvents } from "@/db/schema";
import { type Db, withScope } from "@/db/scope";

/** Longer than any work on one message takes. After that its worker is dead. */
const LOCK_MINUTES = 3;
const KEEP_DAYS = 30;

export interface Job {
  id: string;
  /** Counts this one, so 1 at the first attempt. */
  attempts: number;
  incoming: Incoming;
  /** What an earlier attempt worked out and could not send. */
  outbox: Answer[] | null;
  businessId: string | null;
}

export type Finished = { businessId?: string } & (
  | { status: "done"; undelivered?: Answer[] }
  /** `error` is a code or the name of an error, never something a customer wrote. */
  | { status: "later"; error: string; minutes: number }
  | { status: "failed"; error: string; undelivered?: Answer[] }
);

/** Keeps what came in and returns the IDs of what was not here yet. */
export async function receive(db: Db, events: Incoming[]): Promise<string[]> {
  if (events.length === 0) return [];
  const rows = await withScope(db, { queue: true }, (tx) =>
    tx
      .insert(inboundEvents)
      .values(
        events.map((event) => ({
          channel: event.channel,
          externalId: event.eventId,
          senderId: event.sender,
          payload: event,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: inboundEvents.id }),
  );
  return rows.map(({ id }) => id);
}

/** Takes one waiting event, the oldest first. Nobody else gets it in the meantime. */
export async function claim(db: Db, ids?: string[]): Promise<Job | null> {
  if (ids?.length === 0) return null;
  const [row] = await withScope(db, { queue: true }, (tx) => {
    const next = tx
      .select({ id: inboundEvents.id })
      .from(inboundEvents)
      .where(
        and(
          eq(inboundEvents.status, "pending"),
          isNotNull(inboundEvents.payload),
          sql`coalesce(${inboundEvents.lockedUntil}, '-infinity') < now()`,
          ids && inArray(inboundEvents.id, ids),
        ),
      )
      .orderBy(asc(inboundEvents.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });
    return tx
      .update(inboundEvents)
      .set({
        attempts: sql`${inboundEvents.attempts} + 1`,
        lockedUntil: inMinutes(LOCK_MINUTES),
        lastError: null,
      })
      .where(eq(inboundEvents.id, sql`(${next})`))
      .returning();
  });
  if (!row?.payload) return null;
  const { id, attempts, payload: incoming, outbox, businessId } = row;
  return { id, attempts, incoming, outbox, businessId };
}

export async function finish(db: Db, job: Job, result: Finished): Promise<void> {
  const { status } = result;
  const isOver = status !== "later";
  await withScope(db, { queue: true }, (tx) =>
    tx
      .update(inboundEvents)
      .set({
        status: isOver ? status : "pending",
        businessId: result.businessId,
        lockedUntil: isOver ? null : inMinutes(result.minutes),
        finishedAt: isOver ? sql`now()` : null,
        lastError: status === "done" ? null : result.error,
        ...(isOver ? { outbox: null, undelivered: result.undelivered?.length ? result.undelivered : null } : {}),
        ...(status === "done" ? { payload: null } : {}),
      })
      // Whoever took over after our lock ran out has counted another attempt.
      .where(and(eq(inboundEvents.id, job.id), eq(inboundEvents.attempts, job.attempts))),
  );
}

/**
 * Drops a message that its sender has taken back, unless somebody is working on
 * it right now. Then its result has to be cleaned up afterwards.
 */
export async function withdraw(
  db: Db,
  { channel, sender, messageId }: Pick<Incoming, "channel" | "sender"> & { messageId: string },
): Promise<"withdrawn" | "not_waiting"> {
  const rows = await withScope(db, { queue: true }, (tx) =>
    tx
      .update(inboundEvents)
      .set({ status: "done", payload: null, outbox: null, finishedAt: sql`now()` })
      .where(
        and(
          eq(inboundEvents.channel, channel),
          eq(inboundEvents.senderId, sender),
          sql`${inboundEvents.payload} ->> 'messageId' = ${messageId}`,
          sql`${inboundEvents.payload} ->> 'kind' <> 'unsent'`,
          // Waiting for its first or for another attempt, or given up.
          sql`(${inboundEvents.attempts} = 0 or ${inboundEvents.lastError} is not null)`,
        ),
      )
      .returning({ id: inboundEvents.id }),
  );
  return rows.length > 0 ? "withdrawn" : "not_waiting";
}

/**
 * Puts together what this person gets now: what they have not been told yet, and
 * these answers. It stays with the event, so that every attempt sends the same.
 */
export function pack(
  db: Db,
  { id, attempts, incoming: { channel, sender } }: Job,
  answers: Answer[],
  { most, businessId }: { most: number; businessId?: string },
): Promise<Answer[]> {
  return withScope(db, { queue: true }, async (tx) => {
    const waiting = await tx
      .select({ id: inboundEvents.id, answers: inboundEvents.undelivered })
      .from(inboundEvents)
      .where(
        and(
          eq(inboundEvents.channel, channel),
          eq(inboundEvents.senderId, sender),
          isNotNull(inboundEvents.undelivered),
        ),
      )
      .orderBy(asc(inboundEvents.createdAt))
      .for("update");
    if (waiting.length > 0) {
      const ids = waiting.map((row) => row.id);
      await tx.update(inboundEvents).set({ undelivered: null }).where(inArray(inboundEvents.id, ids));
    }
    const outbox = [...waiting.flatMap((row) => row.answers ?? []), ...answers].slice(-most);
    const mine = await tx
      .update(inboundEvents)
      .set({ outbox, businessId })
      .where(and(eq(inboundEvents.id, id), eq(inboundEvents.attempts, attempts)))
      .returning({ id: inboundEvents.id });
    if (mine.length === 0) throw new TakenOver();
    return outbox;
  });
}

/** Our lock ran out, and another worker does this now. */
class TakenOver extends Error {
  override name = "TakenOver";
}

/** Failed work keeps what the customer sent, so that we can look into it. Not for ever. */
export async function forgetOld(db: Db): Promise<void> {
  await withScope(db, { queue: true }, (tx) =>
    tx
      .update(inboundEvents)
      .set({ payload: null, undelivered: null, outbox: null, senderId: null })
      .where(
        and(
          lt(inboundEvents.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`),
          isNotNull(inboundEvents.senderId),
        ),
      ),
  );
}

const inMinutes = (minutes: number) => sql`now() + make_interval(mins => ${minutes})`;
