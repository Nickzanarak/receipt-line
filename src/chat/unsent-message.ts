import { eq } from "drizzle-orm";
import type { Actor } from "@/auth/actor";
import { cardOf } from "@/chat/actions";
import { billFileId } from "@/entries/file-id";
import type { ChatDeps } from "@/chat/handle";
import { withdraw } from "@/chat/queue";
import type { Answer, Incoming } from "@/chat/types";
import { TryLater } from "@/chat/work";
import { files } from "@/db/schema";
import { type Tx, withScope } from "@/db/scope";
import { forgetFile, trashEntry } from "@/entries/change-entry";
import { entriesOfMessage } from "@/entries/entry";

/**
 * LINE asks that nobody sees what a person has taken back. Its picture goes for
 * good. Its entry only goes to the trash, because the person may still want the
 * numbers in their books.
 */
export async function handleUnsent(
  { db, files: storage }: ChatDeps,
  actor: Actor,
  message: Extract<Incoming, { kind: "unsent" }>,
  lastTry: boolean,
): Promise<Answer[]> {
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(db, { userId: actor.userId }, run);
  const state = await withdraw(db, message);
  const entries = await asThem((tx) => entriesOfMessage(tx, message, { withDeleted: true }));
  if (entries.length === 0 && state === "not_waiting") {
    // It may be in work right now, or arrive after this. Most are simply unknown.
    if (lastTry) return [];
    throw new TryLater("nothing_to_take_back");
  }

  const fileId = billFileId(actor.businessId, message);
  const [file] = await asThem((tx) =>
    tx.select({ path: files.storagePath }).from(files).where(eq(files.id, fileId)),
  );
  if (file) await storage.remove([file.path]);
  await asThem(async (tx) => {
    await forgetFile(tx, actor, fileId);
    for (const { id } of entries) await trashEntry(tx, actor, id);
  });
  return entries
    .filter(({ deleted }) => !deleted)
    .map((entry) => cardOf({ ...entry, deleted: true }, "🗑 คุณยกเลิกข้อความ จึงลบรายการนี้แล้ว"));
}
