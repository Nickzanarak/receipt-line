import { type Actor, actorOf } from "@/auth/actor";
import type { NoteReader } from "@/bill/note-reader";
import type { ReadResult } from "@/bill/read-bill";
import type { ReadContext } from "@/bill/types";
import { handleBill } from "@/chat/bill-message";
import { handleButton } from "@/chat/button";
import { handleText } from "@/chat/text-message";
import { inviteToSignUp, SAY, welcome, welcomeBack } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { handleUnsent } from "@/chat/unsent-message";
import type { ChatChannel, Handle } from "@/chat/work";
import type { Db } from "@/db/scope";
import type { BillFiles } from "@/storage/bill-files";

/** Everything outside of our rules that they need. */
export interface ChatDeps {
  db: Db;
  channel: ChatChannel;
  files: BillFiles;
  readBill(bytes: Uint8Array, ctx: ReadContext): Promise<ReadResult>;
  readNote: NoteReader["read"];
  /** The address that opens a page of our site from the chat, logged in. */
  webLink(path: string): string;
}

/** Decides who is asking, whether they may, and which part of the bot answers. */
export function createHandle(deps: ChatDeps): Handle {
  return async (incoming, { lastTry }) => {
    const { channel, sender: externalId } = incoming;
    const actor = await actorOf(deps.db, { channel, externalId });
    if (!actor) {
      if (incoming.kind === "unsent") return { answers: [], businessId: null };
      const invite = incoming.kind === "hello" ? welcome : inviteToSignUp;
      return { answers: [invite(deps.webLink("/app"))], businessId: null };
    }
    return { answers: await answer(deps, actor, incoming, lastTry), businessId: actor.businessId };
  };
}

async function answer(deps: ChatDeps, actor: Actor, incoming: Incoming, lastTry: boolean): Promise<Answer[]> {
  switch (incoming.kind) {
    case "file":
      if (actor.suspended) return [SAY.suspended];
      return handleBill(deps, actor, incoming, lastTry);
    case "text":
      return handleText(deps, actor, incoming);
    case "button":
      return handleButton(deps, actor, incoming.action);
    case "unsent":
      return handleUnsent(deps, actor, incoming, lastTry);
    case "hello":
      return [welcomeBack(actor.businessName)];
    case "other":
      return [SAY.how];
  }
}
