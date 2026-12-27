import type { Actor } from "@/auth/actor";
import { cardOf, duplicateCard } from "@/chat/actions";
import type { ChatDeps } from "@/chat/handle";
import { nextMonthName, NOT_SAVED, quotaUsedUp, SAY, tooManyUseless } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { TryLater } from "@/chat/work";
import { type Limits, USELESS_PER_DAY } from "@/entries/limits";
import { takeBill } from "@/entries/take-bill";
import { todayInBangkok } from "@/lib/thai-date";

export async function handleBill(
  deps: ChatDeps,
  actor: Actor,
  message: Extract<Incoming, { kind: "file" }>,
  lastTry: boolean,
): Promise<Answer[]> {
  const taken = await takeBill(deps, actor, message, () => deps.channel.download(message.messageId), {
    lastTry,
    onStart: () => deps.channel.busy(message.sender),
  });
  switch (taken.kind) {
    case "saved":
      return [taken.duplicateOf ? duplicateCard(taken.duplicateOf, taken.entry) : cardOf(taken.entry)];
    case "refused":
      return [NOT_SAVED[taken.why]];
    case "limit":
      return [refusalFor(taken.limits)];
    case "gone":
      return [];
    case "not_found":
      return [SAY.sendAgain];
    case "later":
      throw new TryLater(taken.reason, [SAY.billWaits]);
  }
}

const refusalFor = ({ reached, quota }: Limits): Answer =>
  reached === "useless" ? tooManyUseless(USELESS_PER_DAY) : quotaUsedUp(quota, nextMonthName(todayInBangkok()));
