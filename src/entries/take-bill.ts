import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { type BillMediaType, mediaTypeOf } from "@/bill/prepare-file";
import type { FailReason, ReadBill } from "@/bill/read-bill";
import { files } from "@/db/schema";
import { type Db, type Tx, withScope } from "@/db/scope";
import { DUPLICATE, INCOMPLETE, NOT_SAVED, noteUsage, SAVED } from "@/entries/ai-usage";
import type { Who } from "@/entries/entry";
import { billFileId, billPath, type FileSource } from "@/entries/file-id";
import { billLimits, type Limits, markOf } from "@/entries/limits";
import {
  readContextOf,
  type Saved,
  saveBill,
  type SavedBill,
  savedBefore,
  saveSameFile,
  unreadBill,
} from "@/entries/save-bill";
import { logError } from "@/lib/log";
import { todayInBangkok } from "@/lib/thai-date";
import { isBudgetUsed } from "@/service/budget";
import type { BillFiles } from "@/storage/bill-files";

export interface TakeDeps {
  db: Db;
  files: BillFiles;
  readBill: ReadBill;
}

/** Why a file did not become an entry. */
export type NotSaved = Exclude<FailReason, "ai_unavailable" | "ai_could_not_read">;

export type Taken =
  /** `mark` when this bill brought them to 80% or to the end of their quota. */
  | ({ kind: "saved"; mark?: Limits } & Saved)
  | { kind: "refused"; why: NotSaved }
  | { kind: "limit"; limits: Limits }
  /** Its sender took it back, or it cannot be had. Nothing of it is kept. */
  | { kind: "gone" | "not_found" }
  /** The AI is out of order. The file is kept, and the next try goes on from there. */
  | { kind: "later"; reason: string };

export interface TakeOptions {
  /** Then the bill is saved without an amount when nobody can read it now. */
  lastTry: boolean;
  /** Asks for the limits of a file that is kept already, too. */
  limitKept?: boolean;
  /** Called before the slow part. */
  onStart?(): Promise<void>;
}

/**
 * Makes an entry of a file. Keeps the file before the AI sees it, so that no
 * outage can lose a bill. Every step finds what an attempt before it has done.
 */
export async function takeBill(
  deps: TakeDeps,
  who: Who,
  message: FileSource & { at: number },
  load: () => Promise<Uint8Array | "gone" | "not_found" | "too_large">,
  options: TakeOptions,
): Promise<Taken> {
  const { businessId } = who;
  const asThem = <T>(run: (tx: Tx) => Promise<T>) => withScope(deps.db, { userId: who.userId }, run);
  const kept = await asThem((tx) => keptFile(tx, billFileId(businessId, message)));
  const forget = async (file: KeptFile) => {
    // The row goes last: a file that no row knows of would never be removed.
    await deps.files.remove([file.path]);
    await asThem((tx) => tx.delete(files).where(eq(files.id, file.id)));
  };

  if (kept) {
    const before = await asThem((tx) => savedBefore(tx, who, sourceOf(message, kept)));
    if (before) return { kind: "saved", ...before };
  }
  // Only now, and only once: a bill that we have taken is not refused later.
  if (!kept || options.limitKept) {
    const limits = await asThem((tx) => billLimits(tx, businessId));
    if (limits.reached) {
      if (kept) await forget(kept);
      return { kind: "limit", limits };
    }
  }

  await options.onStart?.();
  let file = kept && (await storedFile(deps.files, kept));
  if (!file) {
    const bytes = await load();
    if (bytes === "gone" || bytes === "not_found") {
      // An attempt before this one may have noted the file and not stored it.
      if (kept) await forget(kept);
      return { kind: bytes };
    }
    if (bytes === "too_large") return { kind: "refused", why: bytes };
    const mediaType = mediaTypeOf(bytes);
    if (!mediaType) return { kind: "refused", why: "unsupported_type" };
    file = { id: billFileId(businessId, message), path: billPath(businessId, message, mediaType), sha256: sha256Of(bytes), bytes };
    const facts = { ...file, mediaType, sizeBytes: bytes.byteLength };
    await asThem((tx) => noteFile(tx, businessId, facts));
    await deps.files.put(file.path, bytes, mediaType);
  }
  const { bytes } = file;
  const source = sourceOf(message, file);
  const again = await asThem((tx) => saveSameFile(tx, who, source));
  if (again) return { kind: "saved", ...again };

  // The day on which it was sent. We may only get to it on the next.
  const today = todayInBangkok(new Date(message.at));
  // It has waited since before the budget was used up. The budget is for these too,
  // and at 0 the owner wants no call at all.
  if (kept && (await asThem((tx) => isBudgetUsed(tx)))) {
    if (!options.lastTry) return { kind: "later", reason: "budget" };
    return { kind: "saved", ...(await asThem((tx) => saveBill(tx, who, source, unreadBill(today)))) };
  }
  const result = await deps.readBill(bytes, await asThem((tx) => readContextOf(tx, businessId, today)));
  const note = (outcome: string) => asThem((tx) => noteUsage(tx, businessId, result.usage, outcome));
  const save = async (bill: SavedBill, outcome: string): Promise<Taken> => {
    const saved = await asThem(async (tx) => {
      // Holds back other bills of this business until this one is counted.
      const saved = await saveBill(tx, who, source, bill);
      const counted = saved.duplicateOf ? DUPLICATE : outcome;
      await noteUsage(tx, businessId, result.usage, counted);
      return { ...saved, mark: counted === SAVED ? await markOf(tx, businessId) : undefined };
    }).catch(async (error) => {
      // What the AI cost was undone together with the bill, and is owed all the same.
      await note(NOT_SAVED).catch((error) => logError("could not note what the AI cost", error));
      throw error;
    });
    return { kind: "saved", ...saved };
  };
  if (result.ok) return save(result.bill, result.bill.status === "incomplete" ? INCOMPLETE : SAVED);

  const { reason } = result;
  // Asking again would cost money and end the same way.
  if (reason === "ai_could_not_read") return save(unreadBill(today), reason);
  if (reason === "ai_unavailable") {
    // The detail names the model and the kind of error, and nothing from the bill.
    console.error("the AI could not be reached", result.detail ?? "");
    if (options.lastTry) return save(unreadBill(today), reason);
    await note(reason);
    return { kind: "later", reason };
  }
  await note(reason);
  await forget(file);
  return { kind: "refused", why: reason };
}

interface KeptFile {
  id: string;
  path: string;
  sha256: string;
}

const sourceOf = ({ channel, messageId }: FileSource, { id, sha256 }: KeptFile) => ({
  channel,
  messageId,
  fileId: id,
  sha256,
});
const sha256Of = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export async function keptFile(tx: Tx, id: string): Promise<KeptFile | null> {
  const [file] = await tx
    .select({ id: files.id, path: files.storagePath, sha256: files.sha256 })
    .from(files)
    .where(eq(files.id, id));
  return file ?? null;
}

/** The stored file, or null when it is not there or only a part of it. */
export async function storedFile(storage: BillFiles, kept: KeptFile) {
  const bytes = await storage.get(kept.path);
  return bytes && sha256Of(bytes) === kept.sha256 ? { ...kept, bytes } : null;
}

/** Notes a file that is about to be stored. In this order no stored file is ever unknown. */
export async function noteFile(
  tx: Tx,
  businessId: string,
  { id, path, sha256, mediaType, sizeBytes }: KeptFile & { mediaType: BillMediaType; sizeBytes: number },
): Promise<void> {
  // What an attempt before this one noted may be about other bytes.
  await tx.delete(files).where(eq(files.id, id));
  await tx.insert(files).values({ id, businessId, storagePath: path, sha256, mediaType, sizeBytes });
}
