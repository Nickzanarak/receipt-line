import { z } from "zod";
import type { Incoming } from "@/chat/types";

const EventSchema = z.object({
  type: z.string(),
  /** "standby" when a person answers this chat instead of us. */
  mode: z.literal("active"),
  timestamp: z.number(),
  /** Only one-to-one chats. Groups come in phase 4. */
  source: z.object({ type: z.literal("user"), userId: z.string().min(1) }),
  webhookEventId: z.string().min(1),
  replyToken: z.string().optional(),
  message: z
    .object({
      id: z.string(),
      type: z.string(),
      text: z.string().optional(),
      quotedMessageId: z.string().optional(),
    })
    .optional(),
  postback: z.object({ data: z.string() }).optional(),
  unsend: z.object({ messageId: z.string() }).optional(),
});
type Event = z.infer<typeof EventSchema>;

/** What a webhook event means to us, or null when it needs no work. */
export function toIncoming(event: unknown): Incoming | null {
  const parsed = EventSchema.safeParse(event);
  if (!parsed.success) return null;
  const content = contentOf(parsed.data);
  if (!content) return null;

  const { webhookEventId, source, timestamp, replyToken = null } = parsed.data;
  const from = { channel: "line", eventId: webhookEventId, sender: source.userId } as const;
  return { ...from, at: timestamp, replyToken, ...content } as Incoming;
}

type Content<T = Incoming> = T extends Incoming
  ? Omit<T, "channel" | "eventId" | "sender" | "at" | "replyToken">
  : never;

function contentOf({ type, message, postback, unsend }: Event): Content | null {
  switch (type) {
    case "message":
      if (message?.type === "image" || message?.type === "file") {
        return { kind: "file", messageId: message.id };
      }
      if (message?.type === "text" && message.text !== undefined) {
        const { id: messageId, text, quotedMessageId: repliesTo = null } = message;
        return { kind: "text", messageId, text: storable(text), repliesTo };
      }
      return { kind: "other" };
    case "postback":
      return postback ? { kind: "button", action: storable(postback.data) } : null;
    case "follow":
      return { kind: "hello" };
    case "unsend":
      return unsend ? { kind: "unsent", messageId: unsend.messageId } : null;
    default:
      return null;
  }
}

/** Postgres refuses these two, and with them every other event of the same delivery. */
const storable = (text: string) => text.replaceAll("\0", "").toWellFormed();
