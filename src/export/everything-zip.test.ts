import { eq } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { everythingZip, PART_BYTES, partsOf } from "@/export/everything-zip";
import { addBusiness, addTransaction, createTestDb, type TestBusiness } from "../../tests/helpers/db";
import { memoryFiles } from "../../tests/helpers/files";
import { readXlsx } from "../../tests/helpers/xlsx";

const db = await createTestDb();
const files = memoryFiles();
let shop: TestBusiness;
let number = 0;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.delete(schema.businesses);
  files.stored.clear();
  shop = await addBusiness(db, "shop");
});

type Change = Parameters<typeof addTransaction>[2];
/** An entry with a bill of its own. The content of the file is its number. */
async function addBill(change: Change = {}, { stored = true, sizeBytes = 1, of = shop, mediaType = "image/jpeg" } = {}) {
  const storagePath = `${of.businessId}/${++number}`;
  if (stored) files.stored.set(storagePath, new Uint8Array([number]));
  const [file] = await db
    .insert(schema.files)
    .values({ businessId: of.businessId, storagePath, sha256: "a".repeat(64), mediaType, sizeBytes })
    .returning();
  return { ...(await addTransaction(db, of, { fileId: file.id, ...change })), content: number };
}
const open = async (part = 1) => {
  const zip = await everythingZip({ db, files }, shop, part);
  return zip && unzipSync(new Uint8Array(await new Response(zip).arrayBuffer()));
};
const WORKBOOK = "รายการทั้งหมด.xlsx";

test("holds every entry in a workbook and every bill beside it", async () => {
  const one = await addBill({ vendorName: "เจ๊หมวย", docDate: "2026-12-24" });
  const two = await addBill({ vendorName: "เจ๊หมวย", docDate: "2026-12-24" }, { mediaType: "application/pdf" });
  await addTransaction(db, shop, { description: "กาแฟ", docDate: "2025-01-02" });
  await addBill({ vendorName: "ของร้านอื่น" }, { of: await addBusiness(db, "other") });
  const zip = (await open())!;
  const names = [one, two].map(({ id }, i) => `บิล/2026-12-24_เจ๊หมวย_${id.slice(0, 6)}.${["jpg", "pdf"][i]}`);
  expect(Object.keys(zip).sort()).toEqual([...names, WORKBOOK].sort());
  expect(names.map((name) => zip[name][0])).toEqual([one.content, two.content]);

  const [all, ...months] = readXlsx(zip[WORKBOOK]);
  expect(all.rows[0][0]).toContain("2 ม.ค. 2568 ถึง 24 ธ.ค. 2569");
  expect(months.map(({ name }) => name)).toEqual(["ม.ค. 2568", "ธ.ค. 2569"]);
  // They open the files beside it, also when the account is long gone.
  expect(Object.values(all.links).sort()).toEqual([...names].sort());
  expect(JSON.stringify(all.rows)).toContain("กาแฟ");
});

test("the trash has a folder of its own, without what is gone for good", async () => {
  await addBill({ vendorName: "ร้านเดิม" });
  const { id } = await addBill({ vendorName: "ลบแล้ว", deletedAt: new Date() });
  await addBill({ vendorName: "หมดเวลา", deletedAt: new Date(Date.now() - 31 * 24 * 3600_000) });
  const zip = (await open())!;
  expect(Object.keys(zip).filter((name) => name.startsWith("ถังขยะ/")).sort()).toEqual(
    [`ถังขยะ/บิล/2026-12-24_ลบแล้ว_${id.slice(0, 6)}.jpg`, "ถังขยะ/รายการในถังขยะ.xlsx"].sort(),
  );
  const [trash] = readXlsx(zip["ถังขยะ/รายการในถังขยะ.xlsx"]);
  // From where this workbook is.
  expect(Object.values(trash.links)).toEqual([`บิล/2026-12-24_ลบแล้ว_${id.slice(0, 6)}.jpg`]);
  expect(JSON.stringify(readXlsx(zip[WORKBOOK]).map(({ rows }) => rows))).not.toContain("ลบแล้ว");
  expect(Object.keys(zip).join()).not.toContain("หมดเวลา");
});

test("a name from a bill never leaves its folder and suits every computer", async () => {
  const names = ["../../x", 'a/b\\c:d*e?f"g<h>i|j', "ก".repeat(300), " . ", "", "\u202egpj.exe\n", "ลด 50% #1 & ถุง"];
  for (const vendorName of names) await addBill({ vendorName, description: "" });
  const bills = Object.keys((await open())!).filter((name) => name !== WORKBOOK);
  expect(bills).toHaveLength(names.length);
  for (const name of bills) {
    expect(name).toMatch(/^บิล\/2026-12-24_[^/\\:*?"<>|#%\p{Cc}\p{Cf}]+_[0-9a-f]{6}\.jpg$/u);
    expect(name.length).toBeLessThan(120);
  }
});

test("a file that is missing or cannot be read is named, and the others still come", async () => {
  const gone = await addBill({ vendorName: "หาย" }, { stored: false });
  const broken = await addBill({ vendorName: "เสีย" });
  const fine = await addBill({ vendorName: "ดี" });
  const get = files.get;
  vi.spyOn(files, "get").mockImplementation(async (path) => {
    if (path.endsWith(`/${broken.content}`)) throw new Error("down");
    return get(path);
  });
  const zip = (await open())!;
  const missing = strFromU8(zip["ไฟล์ที่ขาด.txt"]);
  for (const { id } of [gone, broken]) expect(missing).toContain(id.slice(0, 6));
  expect(missing).not.toContain(fine.id.slice(0, 6));
  expect(Object.keys(zip)).toHaveLength(3);
});

test("a bill of two entries is there once, and both lead to it", async () => {
  const { fileId } = await addBill({ vendorName: "หนึ่ง", docDate: "2026-12-01" });
  await addTransaction(db, shop, { fileId, vendorName: "สอง" });
  const zip = (await open())!;
  expect(Object.keys(zip)).toHaveLength(2);
  expect(new Set(Object.values(readXlsx(zip[WORKBOOK])[0].links)).size).toBe(1);
});

test("many bills come in parts that can be loaded in time", async () => {
  const half = PART_BYTES * 0.6;
  const bills = [];
  for (let i = 0; i < 3; i++) bills.push(await addBill({ docDate: `2026-12-0${i + 1}` }, { sizeBytes: half }));
  const parts = await withScope(db, { userId: shop.userId }, (tx) => partsOf(tx, shop.businessId));
  expect(parts).toEqual({ entries: 3, bills: 3, parts: [half, half, half] });
  const zips = [await open(1), await open(2), await open(3)];
  expect(zips.map((zip) => Object.keys(zip!).length)).toEqual([2, 1, 1]);
  expect(zips[0]![WORKBOOK]).toBeDefined();
  expect(zips.flatMap((zip) => Object.entries(zip!).filter(([name]) => name !== WORKBOOK).map(([, bytes]) => bytes[0]))).toEqual(bills.map(({ content }) => content));
  expect([await open(4), await open(0)]).toEqual([null, null]);
});

test("nothing is missing between the parts when an entry is deleted or added in between", async () => {
  const third = PART_BYTES * 0.4;
  const bills = [];
  for (let i = 0; i < 6; i++) bills.push(await addBill({ docDate: `2026-12-0${6 - i}` }, { sizeBytes: third }));
  const found = [await open(1)];
  await db.update(schema.transactions).set({ deletedAt: new Date() }).where(eq(schema.transactions.id, bills[0].id));
  await addBill({ docDate: "2026-11-01" }, { sizeBytes: third });
  found.push(await open(2), await open(3), await open(4));
  const contents = found.flatMap((zip) => Object.entries(zip!).filter(([name]) => !name.endsWith(".xlsx")).map(([, [content]]) => content));
  expect(contents).toEqual([...bills.map(({ content }) => content), number]);
});

test("a new account has one part with an empty workbook", async () => {
  const parts = await withScope(db, { userId: shop.userId }, (tx) => partsOf(tx, shop.businessId));
  expect(parts).toEqual({ entries: 0, bills: 0, parts: [0] });
  expect(Object.keys((await open())!)).toEqual([WORKBOOK]);
});
