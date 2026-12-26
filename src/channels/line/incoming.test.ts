import { describe, expect, test } from "vitest";
import { toIncoming } from "@/channels/line/incoming";

const base = {
  mode: "active",
  timestamp: 1_798_000_000_000,
  source: { type: "user", userId: "U1" },
  webhookEventId: "event-1",
  deliveryContext: { isRedelivery: false },
  replyToken: "reply-1",
};
const from = {
  channel: "line",
  eventId: "event-1",
  sender: "U1",
  at: 1_798_000_000_000,
  replyToken: "reply-1",
};
const message = (content: object) => ({ ...base, type: "message", message: { id: "m1", ...content } });

describe("an event of LINE becomes", () => {
  test.each([
    ["a photo", message({ type: "image" }), { kind: "file", messageId: "m1" }],
    ["a file", message({ type: "file", fileName: "a.pdf", fileSize: 9 }), { kind: "file", messageId: "m1" }],
    [
      "text",
      message({ type: "text", text: "กาแฟ 65" }),
      { kind: "text", messageId: "m1", text: "กาแฟ 65", repliesTo: null },
    ],
    [
      "a reply to a card",
      message({ type: "text", text: "ยอด 100", quotedMessageId: "card-1" }),
      { kind: "text", messageId: "m1", text: "ยอด 100", repliesTo: "card-1" },
    ],
    ["a button", { ...base, type: "postback", postback: { data: "help" } }, { kind: "button", action: "help" }],
    ["a new friend", { ...base, type: "follow", follow: { isUnblocked: false } }, { kind: "hello" }],
    ["a sticker", message({ type: "sticker" }), { kind: "other" }],
    ["a video", message({ type: "video" }), { kind: "other" }],
    ["a kind of message that LINE adds later", message({ type: "hologram" }), { kind: "other" }],
  ])("%s", (_, event, expected) => {
    expect(toIncoming(event)).toEqual({ ...from, ...expected });
  });

  test("text that the database can keep, whatever is in it", () => {
    const event = message({ type: "text", text: "กาแฟ\0 65 \ud83d" });
    expect(toIncoming(event)).toMatchObject({ text: "กาแฟ 65 \ufffd" });
  });

  test("a message that was taken back, which cannot be answered", () => {
    const rest = { ...base, replyToken: undefined };
    expect(toIncoming({ ...rest, type: "unsend", unsend: { messageId: "m1" } })).toEqual({
      ...from,
      replyToken: null,
      kind: "unsent",
      messageId: "m1",
    });
  });
});

test.each([
  ["a group", { ...message({ type: "text", text: "กาแฟ 65" }), source: { type: "group", groupId: "C1", userId: "U1" } }],
  ["a room", { ...message({ type: "image" }), source: { type: "room", roomId: "R1", userId: "U1" } }],
  ["a chat that a human is answering", { ...message({ type: "image" }), mode: "standby" }],
  ["somebody who blocked us", { ...base, type: "unfollow" }],
  ["a kind of event that LINE adds later", { ...base, type: "hologram" }],
  ["nobody", { ...message({ type: "image" }), source: undefined }],
  ["something that is no event", "hello"],
])("nothing is done about %s", (_, event) => {
  expect(toIncoming(event)).toBeNull();
});
