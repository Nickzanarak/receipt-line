import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { visible } from "@/accounts/fields";
import { auditLog, businesses } from "@/db/schema";
import type { Tx } from "@/db/scope";
import type { Who } from "@/entries/entry";
import { addDays, type IsoDate, startOfDay, todayInBangkok } from "@/lib/thai-date";

/** How long somebody can still change their mind. */
export const DAYS_TO_CHANGE_MIND = 7;

/**
 * Starts the wait after which our timer deletes everything (see purge.ts). It
 * ends at midnight, so that the timer comes on the very day that we name.
 */
export async function closeAccount(
  tx: Tx,
  { userId, businessId }: Who,
  typedName: string,
  now = new Date(),
): Promise<{ ok: true; on: IsoDate } | { ok: false; why: "name_differs" }> {
  const [{ name, deleteAfter }] = await tx.select().from(businesses).where(eq(businesses.id, businessId));
  if (visible(typedName) !== visible(name)) return { ok: false, why: "name_differs" };
  if (deleteAfter) return { ok: true, on: todayInBangkok(deleteAfter) };

  const on = addDays(todayInBangkok(now), DAYS_TO_CHANGE_MIND + 1);
  const closed = await tx
    .update(businesses)
    .set({ deleteAfter: startOfDay(on) })
    .where(and(eq(businesses.id, businessId), isNull(businesses.deleteAfter)))
    .returning({ id: businesses.id });
  if (closed.length > 0) {
    await tx.insert(auditLog).values({ businessId, userId, action: "close_account", changes: { deleteOn: { from: null, to: on } } });
  }
  return { ok: true, on };
}

/** False when its time has come: the timer may have removed some of the files already. */
export async function keepAccount(tx: Tx, { userId, businessId }: Who, now = new Date()): Promise<boolean> {
  const kept = await tx
    .update(businesses)
    .set({ deleteAfter: null })
    .where(and(eq(businesses.id, businessId), isNotNull(businesses.deleteAfter), gt(businesses.deleteAfter, now)))
    .returning({ id: businesses.id });
  if (kept.length === 0) return false;
  await tx.insert(auditLog).values({ businessId, userId, action: "keep_account", changes: {} });
  return true;
}
