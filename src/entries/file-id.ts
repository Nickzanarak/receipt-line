import type { BillMediaType } from "@/bill/prepare-file";
import type { EntryRow } from "@/entries/entry";
import { stableId } from "@/lib/stable-id";

/** What a file came with: a chat message, or an upload with an ID of its own. */
export interface FileSource {
  channel: EntryRow["sourceChannel"];
  messageId: string;
}

const EXTENSIONS: Record<BillMediaType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

/** For a file whose kind is only known as text. */
export const fileExtension = (mediaType: string): string => EXTENSIONS[mediaType as BillMediaType] ?? "bin";

/** The ID under which we keep a file. The same at every attempt, so that a second one finds the first. */
export const billFileId = (businessId: string, { channel, messageId }: FileSource) =>
  stableId(businessId, channel, messageId);

export function billPath(businessId: string, source: FileSource, mediaType: BillMediaType): string {
  const name = source.channel === "web" ? `web/${source.messageId}` : billFileId(businessId, source);
  return `${businessId}/${name}.${EXTENSIONS[mediaType]}`;
}
