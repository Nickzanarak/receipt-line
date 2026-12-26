import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Actor } from "@/auth/actor";
import { type BillMediaType, mediaTypeOf } from "@/bill/prepare-file";
import type { ReadResult } from "@/bill/read-bill";
import { cardOf, duplicateCard } from "@/chat/actions";
import { billFileId } from "@/chat/file-id";
import type { ChatDeps } from "@/chat/handle";
import { nextMonthName, NOT_SAVED, quotaUsedUp, SAY, tooManyUseless } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { TryLater } from "@/chat/work";
import { files } from "@/db/schema";
import { type Tx, withScope } from "@/db/scope";
import { DUPLICATE, INCOMPLETE, noteUsage, SAVED } from "@/entries/ai-usage";
import { billLimits, type Limits, USELESS_PER_DAY } from "@/entries/limits";
import {
  type BillSource,
  readContextOf,
  type Saved,
  saveBill,
  type SavedBill,
  savedBefore,
  saveSameFile,
  unreadBill,
} from "@/entries/save-bill";
import { todayInBangkok } from "@/lib/thai-date";

const EXTENSIONS: Record<BillMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};
type FileMessage = Extract<Incoming, { kind: "file" }>;

/**
 * Keeps the file before the AI sees it, so that no outage can lose a bill. Every
 * step finds what an attempt before it has already done.
 */
export async function handleBill(
  deps: ChatDeps,
  actor: Actor,
  message: FileMessage,
  lastTry: boolean,
): Promise<Answer[]> {
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: actor.userId }, run);
  const { businessId } = actor;
  const kept = await asThem((tx) => keptFile(tx, billFileId(businessId, message)));
  if (kept) {
    const before = await asThem((tx) => savedBefore(tx, actor, sourceOf(message, kept)));
    if (before) return [cardFor(before)];
  } else {
    // Only now: a bill that we have taken is not refused later.
    const refusal = refusalFor(await asThem((tx) => billLimits(tx, businessId)));
    if (refusal) return [refusal];
  }

  await deps.channel.busy(message.sender);
  const file = await loadFile(deps, actor, message, kept);
  if (file === "gone" || file === "not_found") {
    // An attempt before this one may have noted the file and not stored it.
    await asThem((tx) => tx.delete(files).where(eq(files.id, billFileId(businessId, message))));
    return file === "gone" ? [] : [SAY.sendAgain];
  }
  if ("refused" in file) return [NOT_SAVED[file.refused]];
  const source = sourceOf(message, file);
  const again = await asThem((tx) => saveSameFile(tx, actor, source));
  if (again) return [cardFor(again)];

  // The day on which it was sent. We may only get to it on the next.
  const today = todayInBangkok(new Date(message.at));
  const result = await deps.readBill(file.bytes, await asThem((tx) => readContextOf(tx, businessId, today)));
  const note = (outcome: string) => asThem((tx) => noteUsage(tx, businessId, result.usage, outcome));
  const save = async (bill: SavedBill, outcome: string) => {
    const saved = await asThem(async (tx) => {
      const saved = await saveBill(tx, actor, source, bill);
      await noteUsage(tx, businessId, result.usage, saved.duplicateOf ? DUPLICATE : outcome);
      return saved;
    });
    return [cardFor(saved)];
  };
  if (result.ok) return save(result.bill, result.bill.status === "incomplete" ? INCOMPLETE : SAVED);

  const { reason } = result;
  // Asking again would cost money and end the same way.
  if (reason === "ai_could_not_read") return save(unreadBill(today), reason);
  if (reason === "ai_unavailable") {
    logReadFailure(result);
    if (lastTry) return save(unreadBill(today), reason);
    await note(reason);
    throw new TryLater(reason, [SAY.billWaits]);
  }
  await note(reason);
  await deps.files.remove([file.path]);
  await asThem((tx) => tx.delete(files).where(eq(files.id, file.id)));
  return [NOT_SAVED[reason]];
}

const cardFor = ({ entry, duplicateOf }: Saved): Answer =>
  duplicateOf ? duplicateCard(duplicateOf, entry) : cardOf(entry);

function refusalFor({ reached, quota }: Limits): Answer | null {
  if (reached === "useless") return tooManyUseless(USELESS_PER_DAY);
  if (reached !== "quota") return null;
  return quotaUsedUp(quota, nextMonthName(todayInBangkok()));
}

interface KeptFile {
  id: string;
  path: string;
  sha256: string;
}

const sourceOf = ({ channel, messageId }: FileMessage, { id, sha256 }: KeptFile): BillSource => ({
  channel,
  messageId,
  fileId: id,
  sha256,
});

async function keptFile(tx: Tx, id: string): Promise<KeptFile | null> {
  const [file] = await tx
    .select({ id: files.id, path: files.storagePath, sha256: files.sha256 })
    .from(files)
    .where(eq(files.id, id));
  return file ?? null;
}

/** The file of this message, from our storage or, the first time, from the chat app. */
async function loadFile(
  { db, channel, files: storage }: ChatDeps,
  { userId, businessId }: Actor,
  message: FileMessage,
  kept: KeptFile | null,
): Promise<(KeptFile & { bytes: Uint8Array }) | "gone" | "not_found" | { refused: "too_large" | "unsupported_type" }> {
  const stored = kept && (await storage.get(kept.path));
  if (stored) return { ...kept, bytes: stored };

  const bytes = await channel.download(message.messageId);
  if (bytes === "gone" || bytes === "not_found") return bytes;
  if (bytes === "too_large") return { refused: bytes };
  const mediaType = mediaTypeOf(bytes);
  if (!mediaType) return { refused: "unsupported_type" };

  // The same at every attempt, so that a second one finds the file of the first.
  const id = billFileId(businessId, message);
  const path = `${businessId}/${id}.${EXTENSIONS[mediaType]}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  // The row comes first: a file that no row knows of would never be removed.
  await withScope(db, { userId }, (tx) =>
    tx
      .insert(files)
      .values({ id, businessId, storagePath: path, sha256, mediaType, sizeBytes: bytes.byteLength })
      .onConflictDoNothing(),
  );
  await storage.put(path, bytes, mediaType);
  return { id, path, sha256, bytes };
}

/** The detail names the model and the kind of error, and nothing from the bill. */
function logReadFailure({ detail }: Extract<ReadResult, { ok: false }>) {
  console.error("the AI could not be reached", detail ?? "");
}
