import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { claim, receive } from "@/chat/queue";
import type { Answer, Incoming } from "@/chat/types";
import { type ChatChannel, type Delivery, type Handle, TryLater, work } from "@/chat/work";
import { channelMessages, inboundEvents } from "@/db/schema";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db);
const say = (text: string): Answer => ({ kind: "text", text });

/** What the person got to see, and how it was sent. */
let sent: { answers: Answer[]; free: boolean; key: string }[] = [];
let next: (Delivery | Error)[] = [];
/** The key and the answers of every attempt, also of those that failed. */
let keys: string[] = [];
let tried: Answer[][] = [];
const channel: ChatChannel = {
  busy: async () => {},
  download: async () => "gone",
  deliver: async ({ replyToken }, answers, key) => {
    keys.push(key);
    tried.push(answers);
    const result = next.shift() ?? {
      sent: answers.map((answer, i) => ({
        messageId: `${key}-${i}`,
        entryId: answer.kind === "card" ? answer.entry.id : null,
      })),
    };
    if (result instanceof Error) throw result;
    if (result !== "quota_used_up") sent.push({ answers, free: replyToken !== null, key });
    return result;
  },
};

let count = 0;
const arrive = async (change: Partial<Incoming> = {}) => {
  const id = `event-${++count}`;
  const incoming = {
    channel: "line",
    eventId: id,
    sender: "U1",
    at: Date.now(),
    replyToken: `reply-${id}`,
    kind: "text",
    messageId: `m-${id}`,
    text: "กาแฟ 65",
    repliesTo: null,
    ...change,
  } as Incoming;
  await receive(db, [incoming]);
  return incoming;
};
const run = (handle: Handle, ids?: string[]) => work({ db, channel, handle }, ids);
const answering = (...answers: Answer[]): Handle => async () => ({ answers, businessId: shop.businessId });
const failing = (error: Error): Handle => () => Promise.reject(error);
const rows = () => db.select().from(inboundEvents).orderBy(inboundEvents.createdAt);
const timePasses = () => db.update(inboundEvents).set({ lockedUntil: null });
const texts = () => sent.map(({ answers }) => answers.map((a) => (a.kind === "text" ? a.text : a.title)));

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(async () => {
  await db.delete(inboundEvents);
  sent = [];
  next = [];
  keys = [];
  tried = [];
});

test("ten messages at once are each answered once, also with two workers", async () => {
  for (let i = 0; i < 10; i++) await arrive();
  const handle: Handle = async (incoming) => ({ answers: [say(incoming.eventId)], businessId: null });
  const results = await Promise.all([run(handle), run(handle)]);
  expect(results[0].done + results[1].done).toBe(10);
  expect(new Set(texts().flat()).size).toBe(10);
  expect(sent).toHaveLength(10);
});

test("answers free of charge while that is possible", async () => {
  await arrive();
  await arrive({ at: Date.now() - 51_000 });
  await run(answering(say("ได้")));
  expect(sent.map(({ free }) => free).sort()).toEqual([false, true]);
});

test("remembers which entry a card is about", async () => {
  const entry = await addTransaction(db, shop);
  await arrive();
  const view = { ...entry, category: "อื่นๆ", deleted: false };
  await run(answering(say("หนึ่ง"), { kind: "card", title: "บันทึกแล้ว", entry: view, buttons: [] }));
  expect(await db.select().from(channelMessages)).toMatchObject([
    { channel: "line", externalId: `${sent[0].key}-1`, transactionId: entry.id, businessId: shop.businessId },
  ]);
});

describe("when something is out of order", () => {
  const outage = new TryLater("ai_unavailable", [say("รับไว้แล้ว")]);

  test("tells the person once, and answers when it works again", async () => {
    await arrive();
    expect(await run(failing(outage))).toEqual({ done: 0, later: 1, failed: 0 });
    // Not before its time.
    expect(await run(answering(say("ได้แล้ว")))).toEqual({ done: 0, later: 0, failed: 0 });
    await timePasses();
    await run(failing(outage));
    await timePasses();
    await run(answering(say("ได้แล้ว")));
    expect(texts()).toEqual([["รับไว้แล้ว"], ["ได้แล้ว"]]);
    // The token for the free answer is spent.
    expect(sent.map(({ free }) => free)).toEqual([true, false]);
    expect(sent[0].key).not.toBe(sent[1].key);
    expect(await rows()).toMatchObject([{ status: "done", attempts: 3, payload: null }]);
  });

  test("sends an answer again under the same key, so that LINE shows it once", async () => {
    await arrive();
    await arrive();
    next = [new Error("no answer"), new Error("no answer")];
    await run(answering(say("ได้")));
    await timePasses();
    await run(answering(say("ได้")));
    expect(keys).toHaveLength(4);
    expect(new Set(keys).size).toBe(2);
  });

  test("waits longer the second time", async () => {
    await arrive();
    const waits: number[] = [];
    for (let i = 0; i < 2; i++) {
      await timePasses();
      await run(failing(outage));
      waits.push(Math.round(((await rows())[0].lockedUntil!.getTime() - Date.now()) / 60_000));
    }
    expect(waits).toEqual([1, 10]);
  });

  test("says at the third attempt that it is the last, and then gives up", async () => {
    await arrive();
    const tries: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      await run(async (_, { lastTry }) => {
        tries.push(lastTry);
        throw outage;
      });
      await timePasses();
    }
    expect(tries).toEqual([false, false, true]);
    expect(await rows()).toMatchObject([{ status: "failed", lastError: "ai_unavailable" }]);
    expect(texts()).toHaveLength(2);
  });

  test("gives up on a message that kills every worker", async () => {
    await arrive();
    for (let i = 0; i < 3; i++) {
      await claim(db);
      await timePasses();
    }
    const handle = vi.fn(answering(say("ได้")));
    await run(handle);
    expect(handle).not.toHaveBeenCalled();
    expect(await rows()).toMatchObject([{ status: "failed", lastError: "worker_died" }]);
    expect(texts()).toHaveLength(1);
  });

  test("a bug of ours is tried again, and nothing the person wrote is logged", async () => {
    await arrive();
    await run(failing(new TypeError("กาแฟ 65 is not a function")));
    expect(await rows()).toMatchObject([{ status: "pending", lastError: "TypeError" }]);
    expect(texts()).toHaveLength(1);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("กาแฟ");
  });

  test("one bad message does not stop the others", async () => {
    await arrive({ text: "bad" } as Partial<Incoming>);
    await arrive();
    const handle: Handle = async (incoming) => {
      if (incoming.kind === "text" && incoming.text === "bad") throw new Error("bad");
      return { answers: [say("ได้")], businessId: null };
    };
    expect(await run(handle)).toEqual({ done: 1, later: 1, failed: 0 });
  });
});

describe("when LINE does not take the answer", () => {
  test("it is sent again later under the same key, so that it cannot arrive twice", async () => {
    await arrive();
    next = [new Error("LINE is down")];
    expect(await run(answering(say("ได้")))).toMatchObject({ later: 1 });
    const [first] = await rows();
    expect(first).toMatchObject({ status: "pending" });
    await timePasses();
    await run(answering(say("ได้")));
    expect(texts()).toEqual([["ได้"]]);
  });

  test("it waits for the next message when the quota for messages is used up", async () => {
    await arrive({ at: 0 });
    next = ["quota_used_up"];
    expect(await run(answering(say("บิลแรก")))).toMatchObject({ done: 1 });
    await arrive({ sender: "U2" });
    await run(answering(say("ของคนอื่น")));
    await arrive();
    await run(answering(say("บิลสอง")));
    await arrive();
    await run(answering(say("บิลสาม")));
    expect(texts()).toEqual([["ของคนอื่น"], ["บิลแรก", "บิลสอง"], ["บิลสาม"]]);
  });

  test("the oldest go when more is waiting than fits in one answer", async () => {
    for (let i = 1; i <= 6; i++) {
      await arrive({ at: 0 });
      next = ["quota_used_up"];
      await run(answering(say(String(i))));
    }
    await arrive();
    await run(answering(say("ใหม่")));
    expect(texts()).toEqual([["3", "4", "5", "6", "ใหม่"]]);
  });
});

describe("what was worked out once", () => {
  test("is not worked out again when only the answer did not get through", async () => {
    await arrive();
    next = [new Error("LINE is down"), new Error("LINE is down")];
    const handle = vi.fn(answering(say("ได้")));
    for (let i = 0; i < 3; i++) {
      await run(handle);
      await timePasses();
    }
    expect(handle).toHaveBeenCalledTimes(1);
    expect(texts()).toEqual([["ได้"]]);
    expect(await rows()).toMatchObject([{ status: "done", outbox: null, businessId: shop.businessId }]);
  });

  test("goes out exactly as it was tried before, because LINE only knows the key", async () => {
    await arrive({ at: 0 });
    next = [new Error("no answer from LINE")];
    await run(answering(say("หนึ่ง")));
    await arrive({ at: 0 });
    next = ["quota_used_up"];
    await run(answering(say("รอ")));
    await timePasses();
    await run(answering(say("หนึ่ง")));
    expect(tried[2]).toEqual(tried[0]);
    await arrive();
    await run(answering(say("สอง")));
    expect(texts()).toEqual([["หนึ่ง"], ["รอ", "สอง"]]);
  });

  test("waits for the next message, with all that waited before, when LINE never takes it", async () => {
    await arrive({ at: 0 });
    next = ["quota_used_up"];
    await run(answering(say("หนึ่ง")));
    await arrive({ at: 0 });
    for (let i = 0; i < 3; i++) {
      next = [new Error("LINE is down")];
      await run(answering(say("สอง")));
      await timePasses();
    }
    await arrive();
    await run(answering(say("สาม")));
    expect(texts()).toEqual([["หนึ่ง", "สอง", "สาม"]]);
  });

  test("is not lost with a notice that could not be sent", async () => {
    await arrive({ at: 0 });
    next = ["quota_used_up"];
    await run(answering(say("หนึ่ง")));
    await arrive({ at: 0 });
    next = ["quota_used_up"];
    await run(failing(new TryLater("ai_unavailable", [say("รับไว้แล้ว")])));
    await timePasses();
    await run(answering(say("สอง")));
    expect(texts()).toEqual([["หนึ่ง", "สอง"]]);
  });

  test("is kept when every worker died while sending it", async () => {
    await arrive();
    next = [new Error("LINE is down")];
    await run(answering(say("ได้")));
    for (let i = 0; i < 2; i++) {
      await timePasses();
      await claim(db);
    }
    await timePasses();
    await run(answering(say("อีกครั้ง")));
    await arrive();
    await run(answering(say("ถัดไป")));
    expect(texts()).toEqual([["ได้", "ถัดไป"]]);
  });
});
