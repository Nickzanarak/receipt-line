import type { Actor } from "@/auth/actor";
import { readAction } from "@/chat/actions";
import { answerChange } from "@/chat/change-answer";
import type { ChatDeps } from "@/chat/handle";
import { answerMenu } from "@/chat/menu";
import { SAY } from "@/chat/texts";
import type { Answer } from "@/chat/types";
import { type Tx, withScope } from "@/db/scope";
import { changeEntry, confirmEntry, restoreEntry, trashEntry } from "@/entries/change-entry";
import { getEntry } from "@/entries/entry";

/** Buttons stay in the chat for years, so each may be tapped again, and much later. */
export async function handleButton(deps: ChatDeps, actor: Actor, data: string): Promise<Answer[]> {
  const action = readAction(data);
  if (!action) return [SAY.how];
  if (!("entryId" in action)) return answerMenu(deps, actor, action.do);
  const id = action.entryId;
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: actor.userId }, run);

  switch (action.do) {
    case "confirm":
      return answerChange(await asThem((tx) => confirmEntry(tx, actor, id)), "✅ ยืนยันแล้ว");
    case "paid":
      return answerChange(await asThem((tx) => changeEntry(tx, actor, id, { paid: true })));
    case "delete":
      return answerChange(await asThem((tx) => trashEntry(tx, actor, id)));
    case "restore":
      return answerChange(await asThem((tx) => restoreEntry(tx, actor, id)), "↩️ กู้คืนแล้ว");
    case "add":
      if (actor.suspended) return [SAY.suspended];
      return answerChange(await asThem((tx) => restoreEntry(tx, actor, id)));
    case "edit": {
      const entry = await asThem((tx) => getEntry(tx, id));
      if (!entry) return [SAY.notFound];
      return entry.deleted ? answerChange({ ok: true, entry }) : [SAY.howToChange];
    }
  }
}
