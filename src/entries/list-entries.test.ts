import { beforeAll, describe, expect, test } from "vitest";
import * as schema from "@/db/schema";
import { type Tx, withScope } from "@/db/scope";
import { type ListFilter, listEntries, monthsWithEntries, newElsewhere } from "@/entries/list-entries";
import { monthTotals } from "@/entries/month";
import { addBusiness, addTransaction, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "ร้านมาลี");
const other = await addBusiness(db, "ร้านคนอื่น");
const LONG_AGO = new Date("2026-06-01T03:00:00Z");
const NOW = new Date("2026-12-27T08:00:00Z");

const asShop = <T>(run: (tx: Tx) => Promise<T>) => withScope(db, { userId: shop.userId }, run);
const all: ListFilter = { month: "all", words: "", direction: null, categoryId: null, status: null, most: 50 };
const list = (change: Partial<ListFilter> = {}) =>
  asShop((tx) => listEntries(tx, shop.businessId, { ...all, ...change }));
const found = async (change: Partial<ListFilter>) =>
  (await list(change)).entries.map((entry) => entry.description);

let travel: string;
beforeAll(async () => {
  const [category] = await db
    .insert(schema.categories)
    .values({ businessId: shop.businessId, direction: "expense", name: "เดินทาง", position: 1 })
    .returning();
  travel = category.id;
  const add = (change: Parameters<typeof addTransaction>[2]) =>
    addTransaction(db, shop, { createdAt: LONG_AGO, ...change });
  const [photo, pdf] = await db
    .insert(schema.files)
    .values(
      ["image/jpeg", "application/pdf"].map((mediaType, i) => ({
        businessId: shop.businessId,
        storagePath: `${shop.businessId}/${i}`,
        sha256: String(i).repeat(64),
        mediaType,
        sizeBytes: 1,
      })),
    )
    .returning();
  await add({ docDate: "2026-12-20", description: "ลด 100% วันนี้", total: 128400, vendorName: "Makro บางนา", fileId: photo.id });
  await add({ docDate: "2026-12-22", description: "แท็กซี่ 100 บาท", total: 10000, categoryId: travel, docNumber: "IV_77", fileId: pdf.id });
  const income = { direction: "income", categoryId: shop.incomeCategoryId } as const;
  await add({ ...income, docDate: "2026-12-22", description: "ขายหน้าร้าน", total: 500000, createdAt: new Date("2026-06-02T03:00:00Z") });
  const doubts = [{ field: "total", why: "unclear" }] as const;
  await add({ docDate: "2026-12-01", description: "อ่านไม่ชัด", total: 700, status: "needs_review", doubts: [...doubts] });
  await add({ docDate: "2026-12-02", description: "ไม่มียอด", total: null, status: "incomplete" });
  await add({ docDate: "2026-12-03", description: "ยังไม่จ่าย", total: 900, paid: false });
  await add({ docDate: "2026-12-04", description: "ลบแล้ว", total: 11, deletedAt: NOW });
  await add({ docDate: "2026-11-30", description: "เดือนก่อน", total: 300 });
  await addTransaction(db, other, { docDate: "2026-12-22", description: "ของคนอื่น", total: 5 });
});

describe("the list", () => {
  test("has the newest bill first, and of one day what was added last", async () => {
    expect(await found({ month: "2026-12" })).toEqual([
      "ขายหน้าร้าน",
      "แท็กซี่ 100 บาท",
      "ลด 100% วันนี้",
      "ยังไม่จ่าย",
      "ไม่มียอด",
      "อ่านไม่ชัด",
    ]);
    expect(await found({})).toContain("เดือนก่อน");
  });

  test("can be narrowed down in each way", async () => {
    expect(await found({ direction: "income" })).toEqual(["ขายหน้าร้าน"]);
    expect(await found({ categoryId: travel })).toEqual(["แท็กซี่ 100 บาท"]);
    expect(await found({ status: "check" })).toEqual(["ไม่มียอด", "อ่านไม่ชัด"]);
    expect(await found({ status: "unpaid" })).toEqual(["ยังไม่จ่าย"]);
    expect(await found({ status: "saved" })).not.toContain("ไม่มียอด");
  });

  test("and in all ways at once", async () => {
    const filter = { month: "2026-12", direction: "expense", categoryId: travel, status: "saved", words: "แท็กซี่" } as const;
    expect(await found(filter)).toEqual(["แท็กซี่ 100 บาท"]);
    expect(await found({ ...filter, month: "2026-11" })).toEqual([]);
  });

  test("finds words in the shop, the description and the document number", async () => {
    expect(await found({ words: "makro" })).toEqual(["ลด 100% วันนี้"]);
    expect(await found({ words: "หน้าร้าน" })).toEqual(["ขายหน้าร้าน"]);
    expect(await found({ words: "iv_" })).toEqual(["แท็กซี่ 100 บาท"]);
    expect(await found({ words: "100%" })).toEqual(["ลด 100% วันนี้"]);
  });

  test("finds an amount however it is written", async () => {
    for (const words of ["1,284", "1284", "1284.00", "฿1,284.00"]) {
      expect(await found({ words })).toEqual(["ลด 100% วันนี้"]);
    }
    // A number may just as well be part of a name.
    expect(await found({ words: "100" })).toEqual(["แท็กซี่ 100 บาท", "ลด 100% วันนี้"]);
  });

  test("tells which entries have a picture to show", async () => {
    const pictures = (await list()).entries.filter((entry) => entry.picture);
    expect(pictures.map((entry) => entry.description)).toEqual(["ลด 100% วันนี้"]);
  });

  test("shows nothing of another business", async () => {
    expect(await found({ words: "ของคนอื่น" })).toEqual([]);
    expect(await found({ categoryId: other.expenseCategoryId })).toEqual([]);
    const theirs = await asShop((tx) => listEntries(tx, other.businessId, all));
    expect(theirs).toEqual({ entries: [], count: 0, income: 0, expense: 0 });
  });
});

describe("the sums", () => {
  test("are those of the month", async () => {
    const { income, expense, count } = await list({ month: "2026-12" });
    const totals = await asShop((tx) => monthTotals(tx, shop.businessId, "2026-12"));
    expect({ income, expense }).toEqual({ income: totals.income, expense: totals.expense });
    expect({ income, expense, count }).toEqual({ income: 500000, expense: 139100, count: 6 });
  });

  test("cover everything that was found, not only what is shown", async () => {
    const crowd = await addBusiness(db, "ร้านใหญ่");
    for (let i = 0; i < 51; i++) await addTransaction(db, crowd, { total: 100 });
    const read = (most: number) =>
      withScope(db, { userId: crowd.userId }, (tx) => listEntries(tx, crowd.businessId, { ...all, most }));
    const [some, more] = [await read(50), await read(100)];
    expect(some).toMatchObject({ count: 51, expense: 5100 });
    expect(some.entries).toHaveLength(50);
    expect(more).toMatchObject({ count: 51, expense: 5100 });
    expect(more.entries).toHaveLength(51);
  });
});

test("the months that have entries, newest first and without the trash", async () => {
  expect(await asShop((tx) => monthsWithEntries(tx, shop.businessId))).toEqual([
    { month: "2026-12", count: 6 },
    { month: "2026-11", count: 1 },
  ]);
});

test("a bill sent today with an older date is named", async () => {
  const late = await addBusiness(db, "ร้านส่งช้า");
  const today = { createdAt: new Date("2026-12-27T05:00:00Z") };
  await addTransaction(db, late, { ...today, docDate: "2026-05-14", description: "บิลเก่า" });
  await addTransaction(db, late, { ...today, docDate: "2026-12-27", description: "บิลวันนี้" });
  await addTransaction(db, late, { ...today, docDate: "2026-05-15", description: "ลบแล้ว", deletedAt: NOW });
  await addTransaction(db, late, { createdAt: new Date("2026-12-26T07:00:00Z"), docDate: "2026-05-14", description: "ส่งเมื่อวาน" });
  const elsewhere = async (month: string) => {
    const entries = await withScope(db, { userId: late.userId }, (tx) =>
      newElsewhere(tx, late.businessId, month, NOW),
    );
    return entries.map((entry) => entry.description);
  };
  expect(await elsewhere("2026-12")).toEqual(["บิลเก่า"]);
  expect(await elsewhere("2026-05")).toEqual(["บิลวันนี้"]);
});
