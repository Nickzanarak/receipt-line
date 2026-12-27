import sharp from "sharp";
import { readBill } from "@/bill/read-bill";
import type { NoteAnswer, NoteReader } from "@/bill/note-reader";
import { type BillReader, BillReadError, type RawBill, type ReadErrorCode, type Usage } from "@/bill/types";
import { createLineChannel } from "@/channels/line/channel";
import { toIncoming } from "@/channels/line/incoming";
import { type ChatDeps, createHandle } from "@/chat/handle";
import { receive } from "@/chat/queue";
import { type ChatChannel, work } from "@/chat/work";
import { inboundEvents, userIdentities } from "@/db/schema";
import type { BillFiles } from "@/storage/bill-files";
import type { Doing } from "../../scripts/line/messaging";
import { STAND_IN_CHANNEL, startLine } from "../../scripts/line/stand-in";
import { addBusiness, createTestDb, type TestBusiness } from "./db";

const webLink = (path: string) => `https://receipts.example${path}`;
const usage: Usage = { model: "gpt-6-luna", inputTokens: 7000, outputTokens: 260, ms: 2900 };

/** A photo that no other call makes. */
export async function makePhoto(seed = Math.floor(Math.random() * 0xffffff)): Promise<Uint8Array> {
  const color = `#${(seed % 0xffffff).toString(16).padStart(6, "0")}`;
  const image = sharp({ create: { width: 60, height: 40, channels: 3, background: color } });
  return new Uint8Array(await image.png().toBuffer());
}

/**
 * Our whole bot in front of a stand-in for LINE: what a person sends goes
 * through the queue, the rules and the database, and comes back as they see it.
 */
export async function startChat() {
  const db = await createTestDb();
  const line = await startLine(0);
  const channel = createLineChannel({ ...STAND_IN_CHANNEL, apiUrl: line.url, dataUrl: line.url }, webLink);

  const stored = new Map<string, Uint8Array>();
  const files: BillFiles = {
    put: async (path, bytes) => void stored.set(path, bytes),
    get: async (path) => stored.get(path) ?? null,
    remove: async (paths) => paths.forEach((path) => stored.delete(path)),
    link: async (path) => `https://storage.example/${path}`,
    uploadLink: async (path) => `https://storage.example/upload/${path}`,
  };

  /** What the AI answers next. The last one stays. */
  const ai = {
    answers: [] as (RawBill | ReadErrorCode)[],
    calls: 0,
    /** What it answers about typed text. Nothing means: it is out of order. */
    notes: [] as (NoteAnswer | ReadErrorCode)[],
    noteCalls: 0,
  };
  const next = <T,>(list: T[]): T | undefined => (list.length > 1 ? list.shift() : list[0]);
  const reader: BillReader = {
    async read() {
      ai.calls++;
      const answer = next(ai.answers);
      if (!answer) throw new Error("this test did not expect the AI to be asked");
      if (typeof answer === "string") throw new BillReadError("test", answer, usage);
      return { raw: answer, usage };
    },
  };

  const notes: NoteReader = {
    async read() {
      ai.noteCalls++;
      const answer = next(ai.notes) ?? "api";
      if (typeof answer === "string") throw new BillReadError("test", answer, null);
      return { items: answer.items, usage };
    },
  };

  const deps: ChatDeps = {
    db,
    channel,
    files,
    readBill: (bytes, ctx) => readBill(bytes, ctx, reader),
    readNote: notes.read,
    webLink,
  };
  const run = (change: Partial<{ channel: ChatChannel }> = {}) =>
    work({ db, channel, handle: createHandle(deps), ...change });

  /** Lets time pass until work that has to wait is due. */
  const later = async () => {
    await db.update(inboundEvents).set({ lockedUntil: null });
    return run();
  };

  /** Everything the person got since `from`, as the words on their screen. */
  const seenBy = (sender: string, from = 0) =>
    line.messaging.state.sent.slice(from).filter(({ to }) => to === sender).map(({ message }) => wordsOf(message));

  /** Sends these together and gives what came back. */
  async function send(sender: string, ...doings: Doing[]) {
    const before = line.messaging.state.sent.length;
    const events = doings.map((doing) => line.messaging.event(sender, doing));
    await receive(db, events.map(toIncoming).filter((event) => event !== null));
    await run();
    const sent = line.messaging.state.sent.slice(before);
    return {
      events,
      /** One list of words per message. */
      words: seenBy(sender, before),
      text: seenBy(sender, before).flat().join("\n"),
      ids: sent.map(({ id }) => id),
      buttons: sent.flatMap(({ message }) => buttonsOf(message)),
    };
  }

  async function customer(name: string): Promise<TestBusiness & { sender: string }> {
    const business = await addBusiness(db, name);
    const sender = `U-${name}`;
    await db.insert(userIdentities).values({ channel: "line", externalId: sender, userId: business.userId });
    return { ...business, sender };
  }

  return { db, line, channel, deps, stored, ai, run, later, send, seenBy, customer, stop: line.stop };
}
export type Chat = Awaited<ReturnType<typeof startChat>>;

/** Every text on a message, from top to bottom. */
export function wordsOf(message: unknown): string[] {
  const found: string[] = [];
  JSON.stringify(message, (key, value) => {
    if ((key === "text" || key === "label") && typeof value === "string") found.push(value);
    return value;
  });
  return found;
}

export function buttonsOf(message: unknown): { label: string; data?: string; uri?: string; fillInText?: string }[] {
  const found: { label: string }[] = [];
  JSON.stringify(message, (_, value) => {
    if (value?.type === "button") found.push(value.action);
    return value;
  });
  return found;
}
