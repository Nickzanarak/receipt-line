import type { Actor } from "@/auth/actor";
import { readAction } from "@/chat/actions";
import { answerChange, answerConfirm } from "@/chat/change-answer";
import type { ChatDeps } from "@/chat/handle";
import { answerMenu } from "@/chat/menu";
import { monthlyEnded, refusal, SAY } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { type Tx, withScope } from "@/db/scope";
import { changeEntry, confirmEntry, restoreEntry, trashEntry } from "@/entries/change-entry";
import { getEntry } from "@/entries/entry";
import { endMonthly } from "@/entries/monthly";

/** Buttons stay in the chat for years, so each may be tapped again, and much later. */
export async function handleButton(
  deps: ChatDeps,
  actor: Actor,
  { action: data, at }: Extract<Incoming, { kind: "button" }>,
): Promise<Answer[]> {
  const action = readAction(data);
  if (!action) return [SAY.how];
  if ("monthlyId" in action) {
    const name = await withScope(deps.db, { userId: actor.userId }, (tx) => endMonthly(tx, actor, action.monthlyId));
    return [monthlyEnded(name)];
  }
  if (!("entryId" in action)) return answerMenu(deps, actor, action.do);
  const id = action.entryId;
  const by = { ...actor, askedAt: new Date(at) };
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: actor.userId }, run);

  switch (action.do) {
    case "confirm":
      return answerConfirm(await asThem((tx) => confirmEntry(tx, by, id)));
    case "paid":
      return answerChange(await asThem((tx) => changeEntry(tx, by, id, { paid: true })));
    case "delete":
      return answerChange(await asThem((tx) => trashEntry(tx, by, id)));
    case "restore":
      return answerChange(await asThem((tx) => restoreEntry(tx, by, id)), "↩️ กู้คืนแล้ว");
    case "add": {
      const refused = refusal(actor, deps.webLink);
      return refused ? [refused] : answerChange(await asThem((tx) => restoreEntry(tx, by, id)));
    }
    case "edit": {
      const entry = await asThem((tx) => getEntry(tx, id));
      if (!entry) return [SAY.notFound];
      return entry.deleted ? answerChange({ ok: true, entry }) : [SAY.howToChange];
    }
  }
}
