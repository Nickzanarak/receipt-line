import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Actor } from "@/auth/actor";
import { type BillMediaType, mediaTypeOf } from "@/bill/prepare-file";
import { costUsd } from "@/bill/pricing";
import type { ReadResult } from "@/bill/read-bill";
import type { Usage } from "@/bill/types";
import { cardOf } from "@/chat/actions";
import type { ChatDeps } from "@/chat/handle";
import { NOT_SAVED, SAY } from "@/chat/texts";
import type { Answer, Incoming } from "@/chat/types";
import { TryLater } from "@/chat/work";
import { aiUsage, files } from "@/db/schema";
import { type Tx, withScope } from "@/db/scope";
import { entriesOfMessage } from "@/entries/entry";
import { readContextOf, type SavedBill, saveBill, unreadBill } from "@/entries/save-bill";
import { stableId } from "@/lib/stable-id";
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
  const saved = await asThem((tx) => entriesOfMessage(tx, message, { withDeleted: true }));
  if (saved.length > 0) return saved.map((entry) => cardOf(entry));

  await deps.channel.busy(message.sender);
  const file = await keepFile(deps, actor, message);
  if (file === "gone") return [];
  if ("refused" in file) return [NOT_SAVED[file.refused]];

  const today = todayInBangkok();
  const result = await deps.readBill(file.bytes, await asThem((tx) => readContextOf(tx, actor.businessId, today)));
  const save = async (bill: SavedBill, outcome: string) => {
    const source = { channel: message.channel, messageId: message.messageId, fileId: file.id };
    const entry = await asThem(async (tx) => {
      await noteUsage(tx, actor.businessId, result.usage, outcome);
      return saveBill(tx, actor, source, bill);
    });
    return [cardOf(entry)];
  };
  if (result.ok) {
    return save(result.bill, result.bill.status === "incomplete" ? "incomplete" : "saved");
  }

  const { reason } = result;
  // Asking again would cost money and end the same way.
  if (reason === "ai_could_not_read") return save(unreadBill(today), reason);
  if (reason === "ai_unavailable") {
    logReadFailure(result);
    if (lastTry) return save(unreadBill(today), reason);
    await asThem((tx) => noteUsage(tx, actor.businessId, result.usage, reason));
    throw new TryLater(reason, [SAY.billWaits]);
  }
  await asThem((tx) => noteUsage(tx, actor.businessId, result.usage, reason));
  await deps.files.remove([file.path]);
  await asThem((tx) => tx.delete(files).where(eq(files.id, file.id)));
  return [NOT_SAVED[reason]];
}

interface KeptFile {
  id: string;
  path: string;
  bytes: Uint8Array;
}

/** The file of this message, from our storage or, the first time, from the chat app. */
async function keepFile(
  { db, channel, files: storage }: ChatDeps,
  { userId, businessId }: Actor,
  message: FileMessage,
): Promise<KeptFile | "gone" | { refused: "too_large" | "unsupported_type" }> {
  // The same at every attempt, so that a second one finds the file of the first.
  const id = stableId(businessId, message.channel, message.messageId);
  const [known] = await withScope(db, { userId }, (tx) =>
    tx.select({ path: files.storagePath }).from(files).where(eq(files.id, id)),
  );
  const stored = known && (await storage.get(known.path));
  if (stored) return { id, path: known.path, bytes: stored };

  const bytes = await channel.download(message.messageId);
  if (bytes === "gone") return bytes;
  if (bytes === "too_large") return { refused: bytes };
  const mediaType = mediaTypeOf(bytes);
  if (!mediaType) return { refused: "unsupported_type" };

  const path = `${businessId}/${id}.${EXTENSIONS[mediaType]}`;
  // The row comes first: a file that no row knows of would never be removed.
  await withScope(db, { userId }, (tx) =>
    tx
      .insert(files)
      .values({
        id,
        businessId,
        storagePath: path,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        mediaType,
        sizeBytes: bytes.byteLength,
      })
      .onConflictDoNothing(),
  );
  await storage.put(path, bytes, mediaType);
  return { id, path, bytes };
}

async function noteUsage(tx: Tx, businessId: string, usage: Usage | null, outcome: string) {
  if (!usage) return;
  const { model, inputTokens, outputTokens, ms } = usage;
  await tx
    .insert(aiUsage)
    .values({ businessId, model, inputTokens, outputTokens, ms, costUsd: costUsd(usage), outcome });
}

/** The detail names the model and the kind of error, and nothing from the bill. */
function logReadFailure({ detail }: Extract<ReadResult, { ok: false }>) {
  console.error("the AI could not be reached", detail ?? "");
}
