import { and, eq, like } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { monthlyEntries, transactions } from "@/db/schema";
import { type Tx, withScope } from "@/db/scope";
import { removeCategory } from "@/entries/edit-categories";
import { addMonthly, changeMonthly, endMonthly, makeMonthly, monthlyOf, MOST_MONTHLY, type NewMonthly, pauseMonthly } from "@/entries/monthly";
import { addBusiness, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();
const shop = await addBusiness(db, "shop");
const other = await addBusiness(db, "other");
const as = <T>(run: (tx: Tx) => Promise<T>, who = shop) => withScope(db, { userId: who.userId }, run);

const RENT: NewMonthly = { direction: "expense", description: "ค่าเช่า", category: "อื่นๆ", total: 800000, day: 5 };
let message = 0;
const add = async (change: Partial<NewMonthly>, today: string) => {
  const added = await as((tx) => addMonthly(tx, shop, `m${++message}`, { ...RENT, ...change }, today));
  if (!added.ok) throw new Error(added.why);
  return added;
};
/** Days of the entries that were made. */
const made = async (id: string) =>
  (await db.select().from(transactions).where(like(transactions.sourceMessageId, `monthly:${id}:%`)).orderBy(transactions.docDate)).map(({ docDate }) => docDate);
const run = (today: string) => withScope(db, { businessId: shop.businessId }, (tx) => makeMonthly(tx, shop.businessId, today));

beforeEach(async () => {
  await db.delete(monthlyEntries);
  await db.delete(transactions);
});

test("becomes an entry that is not paid, three days before its day, and once", async () => {
  const { monthly } = await add({}, "2027-01-10");
  expect(monthly).toMatchObject({ description: "ค่าเช่า", total: 800000, day: 5, nextDate: "2027-02-05", paused: false });
  await run("2027-02-01");
  expect(await made(monthly.id)).toEqual([]);
  await run("2027-02-02");
  await run("2027-02-02");
  const [entry] = await db.select().from(transactions);
  expect(entry).toMatchObject({ docDate: "2027-02-05", dueDate: "2027-02-05", paid: false, total: 800000, status: "saved", description: "ค่าเช่า", createdBy: shop.userId, reminded: 0 });
  expect(await made(monthly.id)).toEqual(["2027-02-05"]);
  expect((await as((tx) => monthlyOf(tx, shop.businessId)))[0].nextDate).toBe("2027-03-05");
});

test("whose day is near is made at once, and comes along with the answer", async () => {
  const { monthly, made: entries } = await add({ day: 12 }, "2027-01-10");
  expect(entries).toMatchObject([{ docDate: "2027-01-12", dueDate: "2027-01-12", paid: false }]);
  expect(monthly.nextDate).toBe("2027-02-12");
});

test("the 31st is the last day of every month", async () => {
  const { monthly } = await add({ day: 31 }, "2027-01-01");
  for (const today of ["2027-01-30", "2027-02-26", "2027-03-30", "2027-04-28"]) await run(today);
  expect(await made(monthly.id)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
});

test("days that were missed are made up for", async () => {
  const { monthly } = await add({}, "2027-01-10");
  await run("2027-04-20");
  expect(await made(monthly.id)).toEqual(["2027-02-05", "2027-03-05", "2027-04-05"]);
});

test("an entry that was deleted does not come back", async () => {
  const { monthly } = await add({ day: 12 }, "2027-01-10");
  await db.delete(transactions);
  await run("2027-01-11");
  expect(await made(monthly.id)).toEqual([]);
});

test("a pause leaves days out, and it goes on with the next one", async () => {
  const { monthly } = await add({}, "2027-01-10");
  await as((tx) => pauseMonthly(tx, shop, monthly.id, true, "2027-01-11"));
  await run("2027-03-20");
  expect(await made(monthly.id)).toEqual([]);
  expect(await as((tx) => pauseMonthly(tx, shop, monthly.id, false, "2027-03-20"))).toMatchObject({ paused: false, nextDate: "2027-04-05" });
});

test("a change is for those to come, and no month gets two", async () => {
  const { monthly } = await add({ day: 12 }, "2027-01-10");
  const change = { ...RENT, day: 20, total: 850000 };
  expect(await as((tx) => changeMonthly(tx, shop, monthly.id, change, "2027-01-11"))).toMatchObject({ day: 20, total: 850000, nextDate: "2027-02-20" });
  await run("2027-02-19");
  const rows = await db.select().from(transactions).orderBy(transactions.docDate);
  expect(rows.map(({ docDate, total }) => [docDate, total])).toEqual([["2027-01-12", 800000], ["2027-02-20", 850000]]);
});

test("ends, and its entries stay", async () => {
  const { monthly } = await add({ day: 12 }, "2027-01-10");
  expect(await as((tx) => endMonthly(tx, shop, monthly.id))).toBe("ค่าเช่า");
  expect(await as((tx) => endMonthly(tx, shop, monthly.id))).toBeNull();
  expect(await made(monthly.id)).toHaveLength(1);
});

test("the same message twice sets one up", async () => {
  for (let i = 0; i < 2; i++) await as((tx) => addMonthly(tx, shop, "twice", RENT, "2027-01-10"));
  expect(await as((tx) => monthlyOf(tx, shop.businessId))).toHaveLength(1);
});

test("there is an end to how many", async () => {
  for (let i = 0; i < MOST_MONTHLY; i++) await add({}, "2027-01-10");
  expect(await as((tx) => addMonthly(tx, shop, "one more", RENT, "2027-01-10"))).toEqual({ ok: false, why: "too_many" });
});

test("somebody else can do nothing with it", async () => {
  const { monthly } = await add({}, "2027-01-10");
  expect(await as((tx) => changeMonthly(tx, other, monthly.id, RENT, "2027-01-10"), other)).toBeNull();
  expect(await as((tx) => pauseMonthly(tx, other, monthly.id, true, "2027-01-10"), other)).toBeNull();
  expect(await as((tx) => endMonthly(tx, other, monthly.id), other)).toBeNull();
  expect(await as((tx) => monthlyOf(tx, other.businessId), other)).toEqual([]);
});

test("goes to อื่นๆ when its category is removed", async () => {
  const { monthly } = await add({ category: "ค่าเช่า" }, "2027-01-10");
  const { categories } = await import("@/db/schema");
  const [made] = await db.insert(categories).values({ businessId: shop.businessId, direction: "expense", name: "ค่าเช่าร้าน", position: 1 }).returning();
  await as((tx) => changeMonthly(tx, shop, monthly.id, { ...RENT, category: "ค่าเช่าร้าน" }, "2027-01-10"));
  expect((await as((tx) => monthlyOf(tx, shop.businessId)))[0].category).toBe("ค่าเช่าร้าน");
  expect(await as((tx) => removeCategory(tx, shop, made.id))).toEqual({ ok: true });
  expect((await as((tx) => monthlyOf(tx, shop.businessId)))[0].category).toBe("อื่นๆ");
  expect(await db.$count(monthlyEntries, and(eq(monthlyEntries.categoryId, made.id)))).toBe(0);
});
