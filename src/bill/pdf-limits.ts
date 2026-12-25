import { inflateSync } from "node:zlib";
import {
  PDFArray,
  type PDFContext,
  PDFName,
  PDFNumber,
  PDFObjectStreamParser,
  type PDFRawStream,
  PDFXRefStreamParser,
} from "pdf-lib";

/** Bills of a few pages stay far below these. */
const MAX_UNPACKED_BYTES = 5 * 1024 * 1024;
const MAX_OBJECTS = 100_000;

const unpackedBytes = new WeakMap<PDFContext, number>();
const refused = new WeakSet<PDFContext>();

/**
 * Whether loading this document was cut short because it unpacks into something
 * huge. pdf-lib skips a part that throws, so the result must be checked.
 */
export function wasRefused(context: PDFContext): boolean {
  return refused.has(context);
}

// pdf-lib unpacks these two kinds of stream while loading and has no limit of
// its own: 1.5 MB can take gigabytes and stop the server. It offers no setting
// for this, so the check goes in front of its two entry points.
const readObjects = PDFObjectStreamParser.forStream;
PDFObjectStreamParser.forStream = (stream, shouldWaitForTick) => {
  refuseIfHuge(stream);
  return readObjects(stream, shouldWaitForTick);
};
const readTable = PDFXRefStreamParser.forStream;
PDFXRefStreamParser.forStream = (stream) => {
  refuseIfHuge(stream);
  return readTable(stream);
};

function refuseIfHuge(stream: PDFRawStream): void {
  const { context } = stream.dict;
  try {
    const size = (unpackedBytes.get(context) ?? 0) + unpackedSize(stream);
    unpackedBytes.set(context, size);
    if (size > MAX_UNPACKED_BYTES || tableLength(stream) > MAX_OBJECTS) throw new Error("too big");
  } catch (error) {
    refused.add(context);
    throw error;
  }
}

/** Throws above the limit without unpacking the rest, and for any unusual packing. */
function unpackedSize({ dict, contents }: PDFRawStream): number {
  let filter = dict.lookup(PDFName.of("Filter"));
  if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);
  if (!filter) return contents.length;
  if (filter !== PDFName.of("FlateDecode")) throw new Error("unusual filter");
  return inflateSync(contents, { maxOutputLength: MAX_UNPACKED_BYTES }).length;
}

/** How many entries a cross-reference table claims to have. */
function tableLength({ dict }: PDFRawStream): number {
  const index = dict.lookup(PDFName.of("Index"));
  if (!(index instanceof PDFArray)) return dict.lookupMaybe(PDFName.of("Size"), PDFNumber)?.asNumber() ?? 0;
  let length = 0;
  for (let i = 1; i < index.size(); i += 2) length += index.lookup(i, PDFNumber).asNumber();
  return length;
}
