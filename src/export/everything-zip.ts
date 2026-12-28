import { makeZip } from "client-zip";
import { eq } from "drizzle-orm";
import { files } from "@/db/schema";
import { type Db, type Tx, withScope } from "@/db/scope";
import { allEntries, type FullEntry, type Who } from "@/entries/entry";
import { fileExtension } from "@/entries/file-id";
import { entriesWorkbook } from "@/export/entries-workbook";
import { MOST_ENTRIES } from "@/export/range";
import { logError } from "@/lib/log";
import { todayInBangkok } from "@/lib/thai-date";
import type { BillFiles } from "@/storage/bill-files";

/** Vercel ends a download after five minutes. This much fits in at 3 megabits a second. */
export const PART_BYTES = 100 * 1024 * 1024;
/** How many files we fetch from the storage at the same time. */
const AT_ONCE = 6;
const TRASH = "ถังขยะ/";

/** A bill, and where it is in the ZIP. */
interface Bill {
  name: string;
  path: string;
  bytes: number;
  keptAt: Date;
}

/** How much there is to take out, and the size of each part. */
export async function partsOf(tx: Tx, businessId: string): Promise<{ entries: number; bills: number; parts: number[] }> {
  const { entries, bills } = await planOf(tx, businessId);
  const parts = split(bills).map((part) => part.reduce((sum, { bytes }) => sum + bytes, 0));
  return { entries: entries.length, bills: bills.length, parts };
}

/**
 * Everything of a business in one ZIP: the entries as Excel files and the bills
 * beside them. Sent while it is made, so it needs little memory. The entries
 * are in the first part. Null when there is no such part.
 */
export async function everythingZip(
  deps: { db: Db; files: BillFiles },
  { userId, businessId }: Who,
  part: number,
): Promise<ReadableStream<Uint8Array> | null> {
  const plan = await withScope(deps.db, { userId }, (tx) => planOf(tx, businessId));
  const bills = split(plan.bills)[part - 1];
  if (!bills) return null;
  // Before the first byte is sent, so that a failure is not half a file.
  const workbooks = part === 1 ? await workbooksOf(plan) : [];

  async function* content() {
    yield* workbooks;
    const missing: string[] = [];
    for (let i = 0; i < bills.length; i += AT_ONCE) {
      const some = bills.slice(i, i + AT_ONCE);
      const loaded = await Promise.all(some.map(({ path }) => load(deps.files, path)));
      for (const [j, { name, keptAt }] of some.entries()) {
        const input = loaded[j];
        if (input) yield { name, input, lastModified: keptAt };
        else missing.push(name);
      }
    }
    if (missing.length > 0) {
      yield { name: "ไฟล์ที่ขาด.txt", input: `เปิดไฟล์เหล่านี้ไม่ได้ กรุณาโหลดใหม่อีกครั้ง\r\n\r\n${missing.join("\r\n")}\r\n` };
    }
  }
  return makeZip(content());
}

type Plan = Awaited<ReturnType<typeof planOf>>;

async function planOf(tx: Tx, businessId: string) {
  const entries = await allEntries(tx, businessId);
  const stored = await tx
    .select({ id: files.id, path: files.storagePath, bytes: files.sizeBytes, mediaType: files.mediaType, keptAt: files.createdAt })
    .from(files)
    .where(eq(files.businessId, businessId));
  const byId = new Map(stored.map((file) => [file.id, file]));
  // Two entries can share a file. The first one names it.
  const bills = new Map<string, Bill>();
  for (const entry of entries) {
    const file = entry.file && byId.get(entry.file.id);
    if (!file || bills.has(file.id)) continue;
    const { path, bytes, mediaType, keptAt } = file;
    bills.set(file.id, { name: `${entry.deleted ? TRASH : ""}บิล/${nameOf(entry)}.${fileExtension(mediaType)}`, path, bytes, keptAt });
  }
  return { entries, bills: [...bills.values()], billOf: ({ file }: FullEntry) => (file && bills.get(file.id)?.name) ?? null };
}

/**
 * Always at least one part, for the entries. The oldest file is the first, so that
 * what is deleted or added between two downloads moves no bill to another part.
 */
function split(bills: Bill[]): Bill[][] {
  const parts: Bill[][] = [[]];
  let size = 0;
  for (const bill of bills.toSorted((a, b) => a.keptAt.getTime() - b.keptAt.getTime() || (a.path < b.path ? -1 : 1))) {
    if (size > 0 && size + bill.bytes > PART_BYTES) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1)!.push(bill);
    size += bill.bytes;
  }
  return parts;
}

/** The entries, and those in the trash. Very many are spread over several files, as Excel gets slow. */
async function workbooksOf({ entries, billOf }: Plan) {
  const kinds = [
    { folder: "", title: "รายการทั้งหมด", rows: entries.filter(({ deleted }) => !deleted) },
    { folder: TRASH, title: "รายการในถังขยะ", rows: entries.filter(({ deleted }) => deleted) },
  ];
  const found: { name: string; input: Uint8Array }[] = [];
  for (const { folder, title, rows } of kinds) {
    if (folder && rows.length === 0) continue;
    for (let i = 0; i === 0 || i < rows.length; i += MOST_ENTRIES) {
      const some = rows.slice(i, i + MOST_ENTRIES);
      const today = todayInBangkok();
      const range = { from: some[0]?.docDate ?? today, to: some.at(-1)?.docDate ?? today };
      // Links to the site end with the account. These open the file that lies beside the workbook.
      const input = await entriesWorkbook(some, range, (entry) => {
        const bill = billOf(entry);
        if (!bill) return null;
        // As it is: Excel does not find the file when Thai letters are written as "%E0…".
        return !folder ? bill : bill.startsWith(folder) ? bill.slice(folder.length) : `../${bill}`;
      });
      found.push({ name: `${folder}${title}${i === 0 ? "" : ` ${i / MOST_ENTRIES + 1}`}.xlsx`, input });
    }
  }
  return found;
}

async function load(files: BillFiles, path: string): Promise<Uint8Array | null> {
  try {
    return await files.get(path);
  } catch (error) {
    logError("a file is missing in a download", error);
    return null;
  }
}

/** "2026-12-24_เจ๊หมวยผักสด_1a2b3c", with nothing in it that a computer does not allow in a name, or Excel in a link. */
function nameOf({ id, docDate, vendorName, description }: FullEntry): string {
  const clean = (text: string | null) =>
    [...(text ?? "").replace(/[<>:"/\\|?*#%\s\p{Cc}\p{Cf}]+/gu, " ").trim()].slice(0, 60).join("").trim();
  return `${docDate}_${clean(vendorName) || clean(description) || "ไม่มีชื่อ"}_${id.slice(0, 6)}`;
}
