import type { Tx } from "@/db/scope";
import type { Change } from "@/entries/apply-change";
import { type Changed, changeEntry, confirmEntry, lock } from "@/entries/change-entry";
import { categoriesOf } from "@/entries/categories";
import { getEntry, getFullEntry, type Who } from "@/entries/entry";

export type Edited = Changed | { ok: false; why: "changed_meanwhile" };

/**
 * Saves what somebody typed on the page of an entry. `seen` is when the entry
 * had last changed as they saw it: nothing newer is overwritten without a word.
 */
export async function editEntry(
  tx: Tx,
  who: Who,
  id: string,
  change: Change,
  { seen, confirm }: { seen: Date; confirm: boolean },
): Promise<Edited> {
  if (!(await lock(tx, who, id))) return { ok: false, why: "not_found" };
  const now = (await getFullEntry(tx, id))!;
  // Not "later than": the clocks of the database and of the server differ.
  if (now.updatedAt.getTime() !== seen.getTime()) {
    // The second tap on a button finds what the first one did.
    const isDone =
      Object.entries(change).every(([name, value]) => now[name as keyof Change] === value) &&
      (!confirm || now.status !== "needs_review");
    if (!isDone) return { ok: false, why: "changed_meanwhile" };
    return { ok: true, entry: (await getEntry(tx, id))! };
  }
  if (change.category !== undefined) {
    const side = change.direction ?? now.direction;
    const names = (await categoriesOf(tx, who.businessId)).filter(({ direction }) => direction === side).map(({ name }) => name);
    // It was chosen from a list, so a similar name is not what they meant.
    if (!names.includes(change.category)) return { ok: false, why: "no_such_category", categories: names };
  }
  const changed = Object.keys(change).length > 0 ? await changeEntry(tx, who, id, change) : null;
  if (changed && !changed.ok) return changed;
  // They can only say of doubts they have seen that all is right.
  const isNew = changed?.entry.doubts.some(
    ({ field, why }) => !now.doubts.some((old) => old.field === field && old.why === why),
  );
  if (confirm && !isNew) return confirmEntry(tx, who, id);
  return changed ?? { ok: true, entry: (await getEntry(tx, id))! };
}
