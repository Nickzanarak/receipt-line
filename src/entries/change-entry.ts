import { isDeepStrictEqual } from "node:util";
import { and, eq, gt, not, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { auditLog, channelMessages, files, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { applyChange, type Change, type Changeable } from "@/entries/apply-change";
import { categoriesOf, findCategory, pickCategory } from "@/entries/categories";
import { type EntryRow, type EntryView, getEntry, isExpired, type Who } from "@/entries/entry";

export type Changed =
  /**
   * Also when there was nothing left to do. Whether it is in the trash is in the
   * entry. `outdated` when they have said something else about it since.
   */
  | { ok: true; entry: EntryView; outdated?: true }
  /** Does not exist, was deleted for good, or belongs to somebody else. */
  | { ok: false; why: "not_found" }
  | { ok: false; why: "no_such_category"; categories: string[] };

/** Somebody who changes an entry, and when they said so. Without a time it is now. */
export interface By extends Who {
  askedAt?: Date;
}

type History = Record<string, { from: unknown; to: unknown }>;

/** Applies what the customer says about an entry. One in the trash stays as it is. */
export async function changeEntry(
  tx: Tx,
  who: By,
  id: string,
  { category, ...change }: Change,
): Promise<Changed> {
  const before = await lock(tx, who, id);
  if (!before) return { ok: false, why: "not_found" };
  if (await isOutdated(tx, who, id)) return shown(tx, id, { outdated: true });
  if (before.deletedAt) return shown(tx, id);

  const next = applyChange(before, change);
  const history = differences(before, next);
  const all = await categoriesOf(tx, who.businessId);
  const old = all.find(({ id }) => id === before.categoryId)!;
  const chosen =
    category === undefined
      ? pickCategory(all, next.direction, old.name)
      : findCategory(all, next.direction, category);
  if (!chosen) {
    const categories = all.filter(({ direction }) => direction === next.direction);
    return { ok: false, why: "no_such_category", categories: categories.map(({ name }) => name) };
  }
  if (chosen.name !== old.name) history.category = { from: old.name, to: chosen.name };
  if (Object.keys(history).length > 0) {
    // Another day, or not paid after all: then they want to hear of it again.
    const again = history.dueDate || history.paid ? { reminded: 0 } : {};
    await write(tx, who, id, "edit", { ...valuesOf(next), ...again, categoryId: chosen.id }, history);
  }
  return shown(tx, id);
}

/** The customer has looked at what was in doubt, and it is right. */
export async function confirmEntry(tx: Tx, who: By, id: string): Promise<Changed> {
  const before = await lock(tx, who, id);
  if (!before) return { ok: false, why: "not_found" };
  if (await isOutdated(tx, who, id)) return shown(tx, id, { outdated: true });
  if (!before.deletedAt && before.status === "needs_review") {
    const next = { status: "saved", doubts: [] } as const;
    const history = { status: { from: before.status, to: next.status }, doubts: { from: before.doubts, to: [] } };
    await write(tx, who, id, "confirm", { status: next.status, doubts: [] }, history);
  }
  return shown(tx, id);
}

export async function trashEntry(tx: Tx, who: By, id: string): Promise<Changed> {
  const before = await lock(tx, who, id);
  if (!before) return { ok: false, why: "not_found" };
  if (await isOutdated(tx, who, id)) return shown(tx, id, { outdated: true });
  if (!before.deletedAt) await write(tx, who, id, "delete", { deletedAt: new Date() }, {});
  return shown(tx, id);
}

export async function restoreEntry(tx: Tx, who: By, id: string): Promise<Changed> {
  const before = await lock(tx, who, id);
  if (!before) return { ok: false, why: "not_found" };
  if (await isOutdated(tx, who, id)) return shown(tx, id, { outdated: true });
  if (before.deletedAt) await write(tx, who, id, "restore", { deletedAt: null }, {});
  return shown(tx, id);
}

/**
 * The person has taken back the message with this file, so nobody may see it any
 * more. The stored file itself must be gone before this is called.
 */
export async function forgetFile(tx: Tx, { businessId }: Who, fileId: string): Promise<void> {
  await tx
    .update(transactions)
    .set({ fileId: null })
    .where(and(eq(transactions.businessId, businessId), eq(transactions.fileId, fileId)));
  await tx.delete(files).where(and(eq(files.businessId, businessId), eq(files.id, fileId)));
}

/** The entry a card is about, or the one that was made of the person's own message. */
export async function entryOfMessage(
  tx: Tx,
  { businessId }: Who,
  message: { channel: EntryRow["sourceChannel"]; messageId: string },
): Promise<string | "several" | null> {
  const { channel, messageId } = message;
  const rows = await union(
    tx
      .select({ id: channelMessages.transactionId })
      .from(channelMessages)
      .where(
        and(
          eq(channelMessages.businessId, businessId),
          eq(channelMessages.channel, channel),
          eq(channelMessages.externalId, messageId),
        ),
      ),
    tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.businessId, businessId),
          eq(transactions.sourceChannel, channel),
          eq(transactions.sourceMessageId, messageId),
        ),
      ),
  );
  return rows.length > 1 ? "several" : (rows[0]?.id ?? null);
}

/** The entry whose ID begins with these six letters, as printed on the edit button. */
export async function entryByShortName(tx: Tx, { businessId }: Who, start: string): Promise<string | null> {
  const rows = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.businessId, businessId),
        sql`${transactions.id} between ${`${start}00-0000-0000-0000-000000000000`}::uuid
          and ${`${start}ff-ffff-ffff-ffff-ffffffffffff`}::uuid`,
      ),
    )
    .limit(2);
  return rows.length === 1 ? rows[0].id : null;
}

/** Two changes at the same time wait for each other, so none is based on old values. */
export async function lock(tx: Tx, { businessId }: Who, id: string): Promise<EntryRow | null> {
  const [row] = await tx
    .select()
    .from(transactions)
    .where(and(eq(transactions.businessId, businessId), eq(transactions.id, id), not(isExpired)))
    .for("update");
  return row ?? null;
}

async function write(
  tx: Tx,
  { userId, businessId, askedAt = new Date() }: By,
  id: string,
  action: string,
  values: Partial<EntryRow>,
  changes: History,
) {
  await tx.update(transactions).set(values).where(eq(transactions.id, id));
  await tx.insert(auditLog).values({ businessId, userId, transactionId: id, action, changes, askedAt });
}

/** Whether something they said later has been done already. */
async function isOutdated(tx: Tx, { businessId, askedAt }: By, id: string): Promise<boolean> {
  if (!askedAt) return false;
  const since = and(
    eq(auditLog.businessId, businessId),
    eq(auditLog.transactionId, id),
    gt(auditLog.askedAt, askedAt),
  );
  return (await tx.$count(auditLog, since)) > 0;
}

async function shown(tx: Tx, id: string, more: { outdated?: true } = {}): Promise<Changed> {
  const entry = await getEntry(tx, id);
  return entry ? { ok: true, entry, ...more } : { ok: false, why: "not_found" };
}

const FIELDS = [
  "status",
  "direction",
  "docDate",
  "vendorName",
  "vendorTaxId",
  "branch",
  "description",
  "docNumber",
  "subtotal",
  "discount",
  "vat",
  "wht",
  "total",
  "currency",
  "paid",
  "dueDate",
  "doubts",
] as const satisfies (keyof Changeable)[];

const valuesOf = (entry: Changeable) =>
  Object.fromEntries(FIELDS.map((name) => [name, entry[name]])) as Pick<Changeable, (typeof FIELDS)[number]>;

function differences(before: Changeable, next: Changeable): History {
  const changed = FIELDS.filter((name) => !isDeepStrictEqual(before[name], next[name]));
  return Object.fromEntries(changed.map((name) => [name, { from: before[name], to: next[name] }]));
}
