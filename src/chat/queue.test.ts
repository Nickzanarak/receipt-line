import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, test } from "vitest";
import { claim, finish, forgetOld, pack, receive } from "@/chat/queue";
import type { Answer, Incoming } from "@/chat/types";
import { inboundEvents } from "@/db/schema";
import { withScope } from "@/db/scope";
import { addFullBusiness, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const { businessId, userId } = await addFullBusiness(db, "own");
await db.delete(inboundEvents);
afterEach(async () => void (await db.delete(inboundEvents)));

let count = 0;
const text = (change: Partial<Incoming> = {}): Incoming =>
  ({
    channel: "line",
    eventId: `event-${++count}`,
    sender: "U1",
    at: 0,
    replyToken: "r",
    kind: "text",
    messageId: `m-${count}`,
    text: "กาแฟ 65",
    repliesTo: null,
    ...change,
  }) as Incoming;
const rows = () => db.select().from(inboundEvents).orderBy(inboundEvents.createdAt);
const minutesUntilFree = async () => {
  const [row] = await rows();
  return Math.round((row.lockedUntil!.getTime() - Date.now()) / 60_000);
};

describe("receiving", () => {
  test("keeps every event once, also when it is delivered again", async () => {
    const [first, second] = [text(), text()];
    expect(await receive(db, [first, second])).toHaveLength(2);
    expect(await receive(db, [second, first])).toEqual([]);
    expect((await rows()).map((row) => row.payload)).toEqual(expect.arrayContaining([first, second]));
  });

  test("takes an event that is twice in one delivery once", async () => {
    const event = text();
    expect(await receive(db, [event, event])).toHaveLength(1);
  });

  test("takes an empty delivery", async () => {
    expect(await receive(db, [])).toEqual([]);
  });
});

describe("claiming", () => {
  test("gives every event to one worker only", async () => {
    await receive(db, [text(), text()]);
    const jobs = await Promise.all([claim(db), claim(db), claim(db)]);
    const ids = jobs.flatMap((job) => (job ? [job.id] : []));
    expect(new Set(ids).size).toBe(2);
    expect(ids).toHaveLength(2);
  });

  test("starts with the oldest, or with the ones asked for", async () => {
    const [first] = await receive(db, [text()]);
    const [second] = await receive(db, [text()]);
    expect(await claim(db, [second])).toMatchObject({ id: second, attempts: 1 });
    expect(await claim(db, [second])).toBeNull();
    expect(await claim(db)).toMatchObject({ id: first });
  });

  test("frees an event whose worker died, and counts the attempt", async () => {
    await receive(db, [text()]);
    await claim(db);
    expect(await minutesUntilFree()).toBe(3);
    await db.update(inboundEvents).set({ lockedUntil: sql`now() - interval '1 second'` });
    expect(await claim(db)).toMatchObject({ attempts: 2 });
  });
});

describe("finishing", () => {
  test("empties what was said and never gives the event out again", async () => {
    await receive(db, [text()]);
    const job = await claim(db);
    await finish(db, job!, { status: "done", businessId });
    const [row] = await rows();
    expect(row).toMatchObject({ status: "done", payload: null, businessId, lockedUntil: null });
    expect(row.finishedAt).not.toBeNull();
    expect(await claim(db)).toBeNull();
  });

  test("for later keeps it out of reach until then", async () => {
    await receive(db, [text()]);
    const job = await claim(db);
    await finish(db, job!, { status: "later", error: "ai_unavailable", minutes: 10 });
    expect(await claim(db)).toBeNull();
    expect(await minutesUntilFree()).toBe(10);
    expect((await rows())[0]).toMatchObject({ status: "pending", lastError: "ai_unavailable" });
  });

  test("as failed keeps the event for us to look at", async () => {
    const event = text();
    await receive(db, [event]);
    const job = await claim(db);
    await finish(db, job!, { status: "failed", error: "TypeError" });
    expect((await rows())[0]).toMatchObject({ status: "failed", lastError: "TypeError", payload: event });
    expect(await claim(db)).toBeNull();
  });

  test("changes nothing for a worker that was so slow that another one took over", async () => {
    await receive(db, [text()]);
    const slow = await claim(db);
    await db.update(inboundEvents).set({ lockedUntil: null });
    await claim(db);
    await finish(db, slow!, { status: "failed", error: "timeout" });
    expect((await rows())[0]).toMatchObject({ status: "pending", attempts: 2 });
  });
});

describe("answers that could not be delivered", () => {
  const answer = (text: string): Answer => ({ kind: "text", text });

  test("are handed over once, oldest first, and only to the same person", async () => {
    for (const words of ["หนึ่ง", "สอง"]) {
      await receive(db, [text()]);
      const job = await claim(db);
      await finish(db, job!, { status: "done", undelivered: [answer(words)] });
    }
    const next = async (sender: string) => {
      const ids = await receive(db, [text({ sender })]);
      return pack(db, (await claim(db, ids))!, [answer("ใหม่")], { most: 5, businessId });
    };
    expect(await next("U2")).toEqual([answer("ใหม่")]);
    expect(await next("U1")).toEqual([answer("หนึ่ง"), answer("สอง"), answer("ใหม่")]);
    expect(await next("U1")).toEqual([answer("ใหม่")]);
  });

  test("stay where they are when another worker took over", async () => {
    await receive(db, [text()]);
    await finish(db, (await claim(db))!, { status: "done", undelivered: [answer("หนึ่ง")] });
    const ids = await receive(db, [text()]);
    const slow = (await claim(db, ids))!;
    await db.update(inboundEvents).set({ lockedUntil: null });
    const other = (await claim(db, ids))!;
    await expect(pack(db, slow, [answer("ใหม่")], { most: 5 })).rejects.toThrow();
    expect(await pack(db, other, [answer("ใหม่")], { most: 5 })).toHaveLength(2);
  });
});

test("after 30 days nothing is left of what people said", async () => {
  await receive(db, [text(), text()]);
  const [old, recent] = await rows();
  await db
    .update(inboundEvents)
    .set({
      status: "failed",
      undelivered: [{ kind: "text", text: "ความลับ" }],
      outbox: [{ kind: "text", text: "ความลับ" }],
      createdAt: sql`now() - interval '31 days'`,
    })
    .where(eq(inboundEvents.id, old.id));
  await forgetOld(db);
  expect(await rows()).toMatchObject([
    { id: old.id, payload: null, undelivered: null, outbox: null, senderId: null },
    { id: recent.id, payload: { kind: "text" }, senderId: "U1" },
  ]);
});

describe("the queue in the database", () => {
  test("is open to the queue only, and the queue to nothing else", async () => {
    await receive(db, [text()]);
    const seen = (scope: Parameters<typeof withScope>[1]) =>
      withScope(db, scope, (tx) => tx.select().from(inboundEvents));
    expect(await seen({ queue: true })).toHaveLength(1);
    expect(await seen({ userId })).toEqual([]);
    expect(await seen({ businessId })).toEqual([]);

    const tables = (
      await db.execute<{ name: string }>(
        sql`select table_name as name from information_schema.tables where table_schema = 'public'`,
      )
    ).rows.map(({ name }) => name);
    const open: string[] = [];
    for (const name of tables) {
      const found = await withScope(db, { queue: true }, (tx) =>
        tx.execute(sql`select 1 from ${sql.identifier(name)}`),
      ).catch(() => ({ rows: [] }));
      if ((found as { rows: unknown[] }).rows.length > 0) open.push(name);
    }
    expect(open).toEqual(["inbound_events"]);
  });
});
