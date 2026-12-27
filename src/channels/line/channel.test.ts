import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { createLineChannel } from "@/channels/line/channel";
import type { LineBot } from "@/channels/line/settings";
import type { Answer } from "@/chat/types";
import type { ChatChannel } from "@/chat/work";
import { STAND_IN_CHANNEL, startLine } from "../../../scripts/line/stand-in";

const KEY = "0b2c5c1e-7d1a-8c3f-8a51-1f2e3d4c5b6a";
const OTHER_KEY = "1b2c5c1e-7d1a-8c3f-8a51-1f2e3d4c5b6a";
const webLink = (path: string) => `https://web.example${path}`;
const say = (text: string): Answer[] => [{ kind: "text", text }];

let line: Awaited<ReturnType<typeof startLine>>;
let bot: LineBot;
let channel: ChatChannel;
beforeAll(async () => {
  line = await startLine(0);
  bot = { ...STAND_IN_CHANNEL, apiUrl: line.url, dataUrl: line.url };
});
afterAll(() => line.stop());
beforeEach(() => {
  Object.assign(line.messaging.state, { sent: [], loading: [], failures: [], quotaUsedUp: false, tokensIssued: 0 });
  channel = createLineChannel(bot, webLink);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
const state = () => line.messaging.state;
const tokenFor = (sender: string) =>
  (line.messaging.event(sender, { type: "sticker" }) as { replyToken: string }).replyToken;

describe("an answer", () => {
  test("goes out with the reply token, and tells which message is which", async () => {
    const delivery = await channel.deliver({ sender: "U1", replyToken: tokenFor("U1") }, say("ได้"), KEY);
    expect(state().sent).toMatchObject([{ to: "U1", via: "reply", message: { text: "ได้" } }]);
    expect(delivery).toEqual({ sent: [{ messageId: state().sent[0].id, entryId: null }] });
  });

  test("is pushed when the token is spent or missing", async () => {
    const replyToken = tokenFor("U1");
    await channel.deliver({ sender: "U1", replyToken }, say("หนึ่ง"), KEY);
    await channel.deliver({ sender: "U1", replyToken }, say("สอง"), KEY);
    await channel.deliver({ sender: "U1", replyToken: null }, say("สาม"), OTHER_KEY);
    expect(state().sent.map(({ via }) => via)).toEqual(["reply", "push", "push"]);
  });

  test("is pushed only once under one key", async () => {
    const to = { sender: "U1", replyToken: null };
    const key = crypto.randomUUID();
    const first = await channel.deliver(to, say("ได้"), key);
    expect(await channel.deliver(to, say("ได้"), key)).toEqual(first);
    expect(state().sent).toHaveLength(1);
  });

  test("has to wait when the quota is used up", async () => {
    state().quotaUsedUp = true;
    const to = { sender: "U1", replyToken: null };
    expect(await channel.deliver(to, say("ได้"), crypto.randomUUID())).toBe("quota_used_up");
  });

  test.each([500, 429])("is an error when LINE answers %i", async (status) => {
    await channel.busy("U1");
    state().failures = [status];
    const sending = channel.deliver({ sender: "U1", replyToken: null }, say("ความลับ"), crypto.randomUUID());
    await expect(sending).rejects.toMatchObject({ name: "LineError", code: `status ${status}` });
    await expect(sending).rejects.not.toThrow("ความลับ");
  });
});

describe("a file", () => {
  const send = (bytes: Uint8Array) =>
    (line.messaging.event("U1", { type: "file", bytes }) as { message: { id: string } }).message.id;

  test("is downloaded as it was sent", async () => {
    const bytes = new Uint8Array([1, 2, 3, 255]);
    expect(await channel.download(send(bytes))).toEqual(bytes);
  });

  test("that was taken back is gone", async () => {
    const id = send(new Uint8Array([1]));
    line.messaging.event("U1", { type: "unsend", messageId: id });
    expect(await channel.download(id)).toBe("gone");
  });

  test("that LINE does not have any more is something else", async () => {
    await channel.busy("U1");
    state().failures = [404];
    expect(await channel.download(send(new Uint8Array([1])))).toBe("not_found");
  });

  test("over 10 MB is not taken into memory", async () => {
    expect(await channel.download(send(new Uint8Array(10 * 1024 * 1024)))).toBeInstanceOf(Uint8Array);
    expect(await channel.download(send(new Uint8Array(10 * 1024 * 1024 + 1)))).toBe("too_large");
  });

  test("cannot be had while LINE is out of order", async () => {
    await channel.busy("U1");
    state().failures = [500];
    await expect(channel.download(send(new Uint8Array([1])))).rejects.toMatchObject({ code: "status 500" });
  });
});

describe("the access token", () => {
  test("is used again until shortly before it runs out", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await channel.busy("U1");
      vi.setSystemTime(Date.now() + 13 * 60_000);
      await channel.busy("U1");
      expect(state().tokensIssued).toBe(1);
      vi.setSystemTime(Date.now() + 2 * 60_000);
      await channel.busy("U1");
      expect(state().tokensIssued).toBe(2);
      expect(state().loading).toEqual(["U1", "U1", "U1"]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("is asked for once when several answers go out together", async () => {
    await Promise.all([channel.busy("U1"), channel.busy("U2"), channel.busy("U3")]);
    expect(state().tokensIssued).toBe(1);
  });

  test("is asked for again after LINE failed to give one", async () => {
    const wrong = createLineChannel({ ...bot, channelSecret: "wrong" }, webLink);
    const to = { sender: "U1", replyToken: null };
    await expect(wrong.deliver(to, say("ได้"), KEY)).rejects.toMatchObject({ code: "status 400" });
    await expect(wrong.deliver(to, say("ได้"), KEY)).rejects.toMatchObject({ code: "status 400" });
  });
});

test("nobody notices when the sign that we are working on it fails", async () => {
  state().failures = [500];
  await expect(channel.busy("U1")).resolves.toBeUndefined();
});
