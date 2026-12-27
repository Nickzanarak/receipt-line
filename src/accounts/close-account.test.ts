import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { closeAccount, keepAccount } from "@/accounts/close-account";
import { findActor, mayAdd, sessionFor } from "@/auth/actor";
import * as schema from "@/db/schema";
import { rowsOf, withScope } from "@/db/scope";
import { housekeeping } from "@/entries/purge";
import { saveTyped } from "@/entries/save-typed";
import { makePhoto } from "../../tests/helpers/chat";
import { addFullBusiness, addTransaction, createTestDb, type TestBusiness } from "../../tests/helpers/db";
import { memoryFiles } from "../../tests/helpers/files";

const db = await createTestDb();
const files = memoryFiles();
let shop: TestBusiness;
let other: TestBusiness;
beforeEach(async () => {
  await db.delete(schema.businesses);
  await db.delete(schema.users);
  await db.delete(schema.invites);
  files.stored.clear();
  [shop, other] = [await addFullBusiness(db, "ร้าน มาลี"), await addFullBusiness(db, "ร้านคนอื่น")];
  for (const { businessId } of [shop, other]) files.stored.set(`${businessId}/1.jpg`, new Uint8Array([1]));
});
afterEach(() => void vi.restoreAllMocks());

const asShop = <T>(run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: shop.userId }, run);
const close = (name: string, now?: Date) => asShop((tx) => closeAccount(tx, shop, name, now));
const keep = () => asShop((tx) => keepAccount(tx, shop));
const add = () =>
  asShop((tx) =>
    saveTyped(tx, shop, crypto.randomUUID(), {
      direction: "expense", total: 100, docDate: "2026-12-24", category: "อื่นๆ", description: "x", paid: true,
    }),
  );
const setDue = (at: string) =>
  db.update(schema.businesses).set({ deleteAfter: sql.raw(at) as never }).where(eq(schema.businesses.id, shop.businessId));
const DAY = 24 * 3600_000;

test("the wrong name closes nothing", async () => {
  for (const name of ["", "ร้าน", "ร้านคนอื่น"]) expect(await close(name)).toEqual({ ok: false, why: "name_differs" });
  expect(await findActor(db, shop.userId)).toMatchObject({ closesOn: null });
  await add();
});

test("closing leaves seven whole days, and names the day on which the timer deletes", async () => {
  // 23:30 in Thailand. The timer comes at three in the night.
  const now = new Date("2026-12-28T16:30:00Z");
  expect(await close(" ร้าน   มาลี ", now)).toEqual({ ok: true, on: "2027-01-05" });
  const [{ deleteAfter }] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, shop.businessId));
  expect(deleteAfter!.getTime()).toBeGreaterThanOrEqual(now.getTime() + 7 * DAY);
  expect(deleteAfter!.toISOString()).toBe("2027-01-04T17:00:00.000Z");
  // A second time does not put it off.
  expect(await close("ร้าน มาลี", new Date(now.getTime() + DAY))).toEqual({ ok: true, on: "2027-01-05" });
});

test("a closed account takes nothing new until it is kept", async () => {
  await close("ร้าน มาลี");
  const actor = (await findActor(db, shop.userId))!;
  expect(actor).toMatchObject({ suspended: false, closesOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  expect(mayAdd(actor)).toBe(false);
  await expect(add()).rejects.toThrow("42501");
  expect(await findActor(db, other.userId)).toMatchObject({ closesOn: null });

  expect(await keep()).toBe(true);
  expect(mayAdd((await findActor(db, shop.userId))!)).toBe(true);
  await add();
  const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.businessId, shop.businessId));
  expect(log.map(({ action }) => action)).toEqual(expect.arrayContaining(["close_account", "keep_account"]));
});

test("when its time has come it cannot be kept, as its files may be gone already", async () => {
  await setDue("now() - interval '1 second'");
  expect(await keep()).toBe(false);
  expect(await findActor(db, shop.userId)).toMatchObject({ closesOn: expect.any(String) });
});

test("afterwards nothing of it is left anywhere, and the other shop has everything", async () => {
  const everywhere = async (text: string) => {
    const tables = rowsOf<{ name: string }>(
      await db.execute(sql`select table_name as name from information_schema.tables where table_schema = 'public'`),
    );
    const found: string[] = [];
    for (const { name } of tables) {
      const rows = rowsOf(await db.execute(sql`select 1 from ${sql.identifier(name)} t where t::text like ${`%${text}%`}`));
      if (rows.length > 0) found.push(name);
    }
    return found;
  };
  const before = await everywhere(other.businessId);
  expect(before.length).toBeGreaterThan(5);
  await close("ร้าน มาลี");
  expect(await housekeeping({ db, files })).toMatchObject({ closed: 0, problems: 0 });
  await setDue("now()");
  expect(await housekeeping({ db, files })).toMatchObject({ closed: 1, problems: 0 });
  expect(await housekeeping({ db, files })).toMatchObject({ closed: 0, problems: 0 });

  for (const id of [shop.businessId, shop.userId, "ร้าน มาลี-user"]) expect(await everywhere(id)).toEqual([]);
  expect([...files.stored.keys()]).toEqual([`${other.businessId}/1.jpg`]);
  expect(await everywhere(other.businessId)).toEqual(before);
  // Like anybody new.
  const identity = { channel: "line", externalId: "ร้าน มาลี-user", name: "มาลี" } as const;
  expect(await sessionFor(db, identity)).toEqual({ identity });
});

test("while it waits, the trash is emptied and an unfinished upload is left alone", async () => {
  await addTransaction(db, shop, { deletedAt: new Date(Date.now() - 31 * DAY) });
  const photo = await makePhoto();
  const storagePath = `${shop.businessId}/web/${crypto.randomUUID()}.png`;
  files.stored.set(storagePath, photo);
  await db.insert(schema.files).values({
    businessId: shop.businessId, storagePath, sha256: createHash("sha256").update(photo).digest("hex"),
    mediaType: "image/png", sizeBytes: photo.length, createdAt: new Date(Date.now() - DAY),
  });
  await close("ร้าน มาลี");
  expect(await housekeeping({ db, files })).toEqual({ purged: 1, adopted: 0, closed: 0, problems: 0 });
});
