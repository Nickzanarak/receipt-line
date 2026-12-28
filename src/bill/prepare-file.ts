import convertHeic from "heic-convert";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { wasRefused } from "@/bill/pdf-limits";
import { MAX_FILE_MB, MAX_PDF_PAGES } from "@/entries/allowance";

export const MAX_BYTES = MAX_FILE_MB * 1024 * 1024;
/** Room for a 64-megapixel phone. A small file can claim far more and fill the memory. */
const MAX_PIXELS = 80_000_000;
/** Longest edge the vision model reads; anything larger is wasted upload. */
const MAX_EDGE_PX = 2576;
const JPEG_QUALITY = 85;

export type PreparedFile =
  | { kind: "image"; mediaType: "image/jpeg"; base64: string; width: number; height: number }
  | { kind: "pdf"; base64: string; pages: number };

export type RejectReason =
  | "too_large"
  | "unsupported_type"
  | "unreadable_file"
  | "pdf_too_long"
  | "pdf_encrypted";

export class FileRejected extends Error {
  readonly reason: RejectReason;

  constructor(reason: RejectReason, cause?: unknown) {
    super(reason, { cause });
    this.name = "FileRejected";
    this.reason = reason;
  }
}

interface Deps {
  heicToJpeg: (bytes: Uint8Array) => Promise<Uint8Array>;
}

const defaultDeps: Deps = {
  heicToJpeg: (bytes) => convertHeic({ buffer: bytes, format: "JPEG", quality: 0.92 }),
};

/** Checks an uploaded bill and turns it into what the bill reader accepts. */
export async function prepareFile(
  bytes: Uint8Array,
  deps: Deps = defaultDeps,
): Promise<PreparedFile> {
  if (bytes.byteLength > MAX_BYTES) throw new FileRejected("too_large");

  switch (mediaTypeOf(bytes)) {
    case "application/pdf":
      return preparePdf(bytes);
    case "image/jpeg":
    case "image/png":
    case "image/webp":
      return prepareImage(bytes);
    case "image/heic":
      return prepareImage(await orUnreadable(() => deps.heicToJpeg(bytes)));
    case null:
      throw new FileRejected("unsupported_type");
  }
}

const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"]);

export type BillMediaType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/heic"
  | "application/pdf";

/** Looks at the first bytes only: names and declared types can lie. */
export function mediaTypeOf(bytes: Uint8Array): BillMediaType | null {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));

  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (ascii(0, 3) === "\xff\xd8\xff") return "image/jpeg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && HEIC_BRANDS.has(ascii(8, 12))) return "image/heic";
  return null;
}

async function prepareImage(bytes: Uint8Array): Promise<PreparedFile> {
  const { width, height } = await orUnreadable(() =>
    sharp(bytes, { limitInputPixels: false }).metadata(),
  );
  if (width * height > MAX_PIXELS) throw new FileRejected("too_large");

  // "error" still refuses truncated files but allows the harmless warnings
  // some phone cameras cause.
  const { data, info } = await orUnreadable(() =>
    sharp(bytes, { failOn: "error" })
      .autoOrient()
      .flatten({ background: "white" })
      .resize({
        width: MAX_EDGE_PX,
        height: MAX_EDGE_PX,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer({ resolveWithObject: true }),
  );
  return {
    kind: "image",
    mediaType: "image/jpeg",
    base64: data.toString("base64"),
    width: info.width,
    height: info.height,
  };
}

async function preparePdf(bytes: Uint8Array): Promise<PreparedFile> {
  const doc = await orUnreadable(() =>
    PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }),
  );
  if (doc.isEncrypted) throw new FileRejected("pdf_encrypted");
  if (wasRefused(doc.context)) throw new FileRejected("unreadable_file");

  const pages = await orUnreadable(async () => doc.getPageCount());
  if (pages === 0) throw new FileRejected("unreadable_file");
  if (pages > MAX_PDF_PAGES) throw new FileRejected("pdf_too_long");
  return { kind: "pdf", base64: Buffer.from(bytes).toString("base64"), pages };
}

async function orUnreadable<T>(decode: () => Promise<T>): Promise<T> {
  try {
    return await decode();
  } catch (error) {
    throw new FileRejected("unreadable_file", error);
  }
}
