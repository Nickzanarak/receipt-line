import { and, desc, eq, inArray, isNull, lte, notExists, notInArray, or, sql } from "drizzle-orm";
import { businesses, files, memberships, transactions, users } from "@/db/schema";
import { type Db, rowsOf, type Tx, withScope } from "@/db/scope";
import { KEEP_DAYS } from "@/entries/allowance";
import { isExpired } from "@/entries/entry";
import { type ListedEntry, listedRows } from "@/entries/list-entries";
import { saveBill, saveSameFile, unreadBill } from "@/entries/save-bill";
import { storedFile } from "@/entries/take-bill";
import { logError } from "@/lib/log";
import { todayInBangkok } from "@/lib/thai-date";
import type { BillFiles } from "@/storage/bill-files";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Entries or files in one step. The storage takes up to 1,000 at once. */
const STEP = 200;
/** Leaves the last business time to finish before the server stops us. */
const START_NOTHING_AFTER_MS = 90_000;

export type TrashedEntry = ListedEntry & { deletedAt: Date; daysLeft: number };

/** What can still be taken out of the trash, the last one first, and whether that is all of it. */
export async function trashOf(tx: Tx, businessId: string, most: number): Promise<{ entries: TrashedEntry[]; isAll: boolean }> {
  const found = await listedRows(
    tx,
    and(eq(transactions.businessId, businessId), sql`${transactions.deletedAt} is not null`, sql`not ${isExpired}`),
    [desc(transactions.deletedAt), desc(transactions.id)],
    most + 1,
  );
  const entries = found.slice(0, most).map(({ entry, deletedAt }) => {
    const left = deletedAt!.getTime() + KEEP_DAYS * DAY_MS - Date.now();
    return { ...entry, deletedAt: deletedAt!, daysLeft: Math.min(KEEP_DAYS, Math.max(1, Math.ceil(left / DAY_MS))) };
  });
  return { entries, isAll: found.length <= most };
}

interface Deps {
  db: Db;
  files: BillFiles;
}

/**
 * Deletes for good what is due, and finishes uploads that nobody finished. Runs
 * every night. One business that fails does not stop the others.
 */
export async function housekeeping(deps: Deps) {
  const startedAt = Date.now();
  const counts = { purged: 0, adopted: 0, closed: 0, problems: 0 };
  const due = await withScope(deps.db, { queue: true }, async (tx) =>
    rowsOf<{ id: string }>(await tx.execute(sql`select id from private.businesses_with_chores()`)),
  );
  for (const { id } of due) {
    if (Date.now() - startedAt > START_NOTHING_AFTER_MS) break;
    try {
      if (await deleteClosed(deps, id)) {
        counts.closed++;
        continue;
      }
      await emptyTrash(deps, id, (count) => (counts.purged += count));
      await finishUploads(deps, id, counts);
    } catch (error) {
      counts.problems++;
      logError("housekeeping failed for a business", error);
    }
  }
  return counts;
}

const asJob = <T>({ db }: Deps, businessId: string, run: (tx: Tx) => Promise<T>) =>
  withScope(db, { businessId }, run);

async function emptyTrash(deps: Deps, businessId: string, onPurged: (count: number) => void) {
  for (;;) {
    const { ids, unused } = await asJob(deps, businessId, async (tx) => {
      const due = await tx
        .select({ id: transactions.id, fileId: transactions.fileId })
        .from(transactions)
        .where(and(eq(transactions.businessId, businessId), isExpired))
        .limit(STEP);
      const ids = due.map(({ id }) => id);
      const fileIds = due.flatMap(({ fileId }) => fileId ?? []);
      const others = tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(and(eq(transactions.fileId, files.id), notInArray(transactions.id, ids)));
      const unused =
        fileIds.length === 0
          ? []
          : await tx
              .select({ id: files.id, path: files.storagePath })
              .from(files)
              .where(and(inArray(files.id, fileIds), notExists(others)));
      return { ids, unused };
    });
    if (ids.length === 0) return;
    // The rows go last: a file that no row knows of would never be removed.
    if (unused.length > 0) await deps.files.remove(unused.map(({ path }) => path));
    await asJob(deps, businessId, async (tx) => {
      await tx.delete(transactions).where(and(inArray(transactions.id, ids), isExpired));
      if (unused.length > 0) await tx.delete(files).where(inArray(files.id, unused.map(({ id }) => id)));
    });
    onPurged(ids.length);
  }
}

/**
 * The page was closed after the file was sent, or the account was suspended while
 * a bill from the chat waited for the AI. Its owner believes that we have the bill.
 */
async function finishUploads(deps: Deps, businessId: string, counts: { adopted: number; problems: number }) {
  const { owner, uploads } = await asJob(deps, businessId, async (tx) => {
    const [owner] = await tx
      .select({ userId: memberships.userId, businessId: memberships.businessId, status: users.status })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.businessId, businessId), eq(memberships.role, "owner")));
    const entries = tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.fileId, files.id));
    const uploads = await tx
      .select({ id: files.id, path: files.storagePath, sha256: files.sha256, createdAt: files.createdAt })
      .from(files)
      .innerJoin(businesses, eq(businesses.id, files.businessId))
      .where(
        and(
          eq(files.businessId, businessId),
          eq(businesses.status, "active"),
          isNull(businesses.deleteAfter),
          // The queue may still be at work on one from the chat. After a day it is not.
          sql`${files.createdAt} <= now() - case when ${files.storagePath} like ${`${businessId}/web/%`}
            then interval '3 hours' else interval '1 day' end`,
          notExists(entries),
          // Somebody tries again at this very moment.
          or(isNull(files.claimedUntil), lte(files.claimedUntil, sql`now()`)),
        ),
      )
      .limit(STEP);
    return { owner, uploads };
  });
  // Nothing can be added for them now. It waits until they may.
  if (owner?.status !== "active") return;
  for (const { createdAt, ...kept } of uploads) {
    try {
      if (await storedFile(deps.files, kept)) {
        const messageId = kept.path.split("/").at(-1)!.split(".")[0];
        const source = { channel: "web", messageId, fileId: kept.id, sha256: kept.sha256 } as const;
        await asJob(
          deps,
          businessId,
          async (tx) =>
            (await saveSameFile(tx, owner, source)) ?? saveBill(tx, owner, source, unreadBill(todayInBangkok(createdAt))),
        );
        counts.adopted++;
      } else {
        await deps.files.remove([kept.path]);
        await asJob(deps, businessId, (tx) => tx.delete(files).where(eq(files.id, kept.id)));
      }
    } catch (error) {
      counts.problems++;
      logError("an upload could not be finished", error);
    }
  }
}

/** Deletes a business whose owner has closed the account, when its time has come. */
async function deleteClosed(deps: Deps, businessId: string): Promise<boolean> {
  const { isDue, paths } = await asJob(deps, businessId, async (tx) => ({
    isDue: (await tx.$count(businesses, and(eq(businesses.id, businessId), lte(businesses.deleteAfter, sql`now()`)))) > 0,
    paths: (await tx.select({ path: files.storagePath }).from(files).where(eq(files.businessId, businessId))).map(({ path }) => path),
  }));
  if (!isDue) return false;
  // Also what no row knows of, such as an upload that was begun a second time as another kind of file.
  paths.push(...(await deps.files.list(businessId)).filter((path) => !paths.includes(path)));
  for (let i = 0; i < paths.length; i += STEP) await deps.files.remove(paths.slice(i, i + STEP));
  await asJob(deps, businessId, (tx) => tx.execute(sql`select private.delete_business(${businessId}::uuid)`));
  return true;
}
