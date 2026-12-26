import { cardOf } from "@/chat/actions";
import { noSuchCategory, SAY } from "@/chat/texts";
import type { Answer } from "@/chat/types";
import type { Changed } from "@/entries/change-entry";

/** The entry after a change. One that is in the trash keeps its own title. */
export function answerChange(result: Changed, title?: string): Answer[] {
  if (result.ok) return [cardOf(result.entry, result.entry.deleted ? undefined : title)];
  return [result.why === "not_found" ? SAY.notFound : noSuchCategory(result.categories)];
}
