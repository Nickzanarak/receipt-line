import { cardOf } from "@/chat/actions";
import { noSuchCategory, SAY } from "@/chat/texts";
import type { Answer } from "@/chat/types";
import type { Changed } from "@/entries/change-entry";

/** The entry after a change. The title is left out when it would not be true of the entry. */
export function answerChange(result: Changed, title?: string): Answer[] {
  if (result.ok) {
    const { entry, outdated } = result;
    return [cardOf(entry, entry.deleted || outdated ? undefined : title)];
  }
  return [result.why === "not_found" ? SAY.notFound : noSuchCategory(result.categories)];
}

/** An entry without an amount cannot be right yet, so its card asks for that again. */
export const answerConfirm = (result: Changed): Answer[] =>
  answerChange(result, result.ok && result.entry.status === "incomplete" ? undefined : "✅ ยืนยันแล้ว");
