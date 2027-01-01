import type { EntryView } from "@/entries/entry";

// Between a chat app and our rules. The rules know nothing about LINE, and the
// code for LINE knows nothing about bills.

/** Chat apps we answer in. Telegram and Discord join in phase 2. */
export type ChatApp = "line";

interface From {
  channel: ChatApp;
  /** The same when the app delivers the event a second time. */
  eventId: string;
  /** The person's ID in the chat app. */
  sender: string;
  /** When it happened, in milliseconds. */
  at: number;
  /** Lets us answer once, free of charge, for a short time. */
  replyToken: string | null;
}

export type Incoming = From &
  (
    | { kind: "file"; messageId: string }
    | { kind: "text"; messageId: string; text: string; repliesTo: string | null }
    | { kind: "button"; action: string }
    /** Added us as a friend, or came back. */
    | { kind: "hello" }
    | { kind: "unsent"; messageId: string }
    /** A sticker, a place, a voice message and so on. */
    | { kind: "other" }
  );

export type Button = {
  label: string;
  /** The one most people want. */
  main?: true;
} & (
  | { action: string }
  /** Opens the keyboard with this text already in it, where the app can do so. */
  | { action: string; fill: string }
  | { url: string }
);

/** What our character does beside an answer, in an app that can show it. */
export type Mood = "hello" | "send" | "sum" | "carry" | "done" | "check" | "bin";

export type Answer =
  | { kind: "text"; text: string; buttons?: Button[]; mood?: Mood }
  | { kind: "card"; title: string; entry: EntryView; buttons: Button[] };
