import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { restoreEntry } from "@/entries/change-entry";
import { getFullEntry } from "@/entries/entry";
import { housekeeping, trashOf } from "@/entries/purge";
import { makePhoto } from "../../tests/helpers/chat";
import { addBusiness, addFullBusiness, addTransaction, createTestDb, type TestBusiness } from "../../tests/helpers/db";
import { memoryFiles } from "../../tests/helpers/files";

const db = await createTestDb();
const files = memoryFiles();
const run = () => housekeeping({ db, files });
const HOUR = 3600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const DAYS_30 = 30 * 24;
const NOTHING = { purged: 0, adopted: 0, closed: 0, problems: 0 };

let shop: TestBusiness;
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await db.delete(schema.businesses);
  files.stored.clear();
  shop = await addBusiness(db, "shop");
});

const photo = await makePhoto();
async function addFile(name: string, change: Partial<typeof schema.files.$inferInsert> = {}, bytes: Uint8Array | null = photo) {
  const storagePath = `${shop.businessId}/${name}`;
  if (bytes) files.stored.set(storagePath, bytes);
  const [file] = await db
    .insert(schema.files)
    .values({ businessId: shop.businessId, storagePath, sha256: createHash("sha256").update(photo).digest("hex"), mediaType: "image/png", sizeBytes: photo.length, ...change })
    .returning();
  return file;
}
const exists = async (id: string) => (await db.$count(schema.transactions, eq(schema.transactions.id, id))) === 1;

describe("the trash", () => {
  test("shows what can still be taken out, and for how long", async () => {
    const fresh = await addTransaction(db, shop, { deletedAt: ago(0) });
    const old = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 - 1) });
    const over = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 0.01) });
    await addTransaction(db, shop);
    const asShop = <T>(run: Parameters<typeof withScope<T>>[2]) => withScope(db, { userId: shop.userId }, run);
    const { entries: trash, isAll } = await asShop((tx) => trashOf(tx, shop.businessId, 2));
    expect(isAll).toBe(true);
    expect(await asShop((tx) => trashOf(tx, shop.businessId, 1))).toMatchObject({ entries: [{ id: fresh.id }], isAll: false });
    expect(trash.map(({ id, daysLeft }) => [id, daysLeft])).toEqual([[fresh.id, 30], [old.id, 1]]);
    // The timer has not come yet, and still it is gone.
    expect(await asShop((tx) => restoreEntry(tx, shop, over.id))).toEqual({ ok: false, why: "not_found" });
    expect(await asShop((tx) => getFullEntry(tx, over.id))).toBeNull();
    expect(await asShop((tx) => restoreEntry(tx, shop, old.id))).toMatchObject({ ok: true, entry: { deleted: false } });
  });

  test("is emptied after 30 days, files first", async () => {
    const [one, two] = [await addFile("1.png"), await addFile("2.png")];
    const early = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 - 1), fileId: one.id });
    const due = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 0.01), fileId: two.id });
    await db.insert(schema.auditLog).values({ businessId: shop.businessId, transactionId: due.id, action: "delete", changes: {} });
    expect(await run()).toEqual({ ...NOTHING, purged: 1 });
    expect([await exists(early.id), await exists(due.id)]).toEqual([true, false]);
    expect([...files.stored.keys()]).toEqual([one.storagePath]);
    expect(await db.$count(schema.files)).toBe(1);
    expect(await db.$count(schema.auditLog)).toBe(0);
    expect(await run()).toEqual(NOTHING);
  });

  test("a file that another entry still uses stays", async () => {
    const file = await addFile("1.png");
    const due = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 1), fileId: file.id });
    await addTransaction(db, shop, { fileId: file.id });
    expect(await run()).toEqual({ ...NOTHING, purged: 1 });
    expect(await exists(due.id)).toBe(false);
    expect(files.stored.size).toBe(1);
    expect(await db.$count(schema.files)).toBe(1);
  });

  test("when the storage fails, the entry waits for the next night and other shops do not", async () => {
    const file = await addFile("1.png");
    const due = await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 1), fileId: file.id });
    const other = await addBusiness(db, "other");
    const theirs = await addTransaction(db, other, { deletedAt: ago(DAYS_30 + 1) });
    const remove = vi.spyOn(files, "remove").mockRejectedValue(new Error("down"));
    expect(await run()).toEqual({ ...NOTHING, purged: 1, problems: 1 });
    expect([await exists(due.id), await exists(theirs.id)]).toEqual([true, false]);
    remove.mockRestore();
    expect(await run()).toEqual({ ...NOTHING, purged: 1 });
  });

  test("more than fit into one step all go", async () => {
    for (let i = 0; i < 205; i++) await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 1) });
    expect(await run()).toEqual({ ...NOTHING, purged: 205 });
  });
});

describe("an upload that nobody finished", () => {
  const upload = (hours: number, bytes?: Uint8Array | null) => {
    const id = crypto.randomUUID();
    return addFile(`web/${id}.png`, { createdAt: ago(hours) }, bytes);
  };

  test("becomes an entry without an amount", async () => {
    const file = await upload(3.1);
    await upload(2.9);
    expect(await run()).toEqual({ ...NOTHING, adopted: 1 });
    const [entry] = await db.select().from(schema.transactions);
    expect(entry).toMatchObject({ status: "incomplete", fileId: file.id, sourceChannel: "web", createdBy: shop.userId });
    expect(file.storagePath).toContain(entry.sourceMessageId);
    expect(await run()).toEqual(NOTHING);
  });

  test("is forgotten when the file never came, or only a part of it", async () => {
    await upload(4, null);
    await upload(4, photo.slice(0, 20));
    expect(await run()).toEqual(NOTHING);
    expect(await db.$count(schema.files)).toBe(0);
    expect(files.stored.size).toBe(0);
    expect(await db.$count(schema.transactions)).toBe(0);
  });
});

describe("uploads that cannot be finished", () => {
  const upload = (name: string) => addFile(`web/${name}.png`, { createdAt: ago(4) });

  test("do not keep the others waiting", async () => {
    const [, bad] = [await upload(crypto.randomUUID()), await upload(crypto.randomUUID()), await upload(crypto.randomUUID())];
    const get = files.get;
    const broken = vi.spyOn(files, "get").mockImplementation(async (path) => {
      if (path === bad.storagePath) throw new Error("down");
      return get(path);
    });
    expect(await run()).toEqual({ ...NOTHING, adopted: 2, problems: 1 });
    broken.mockRestore();
  });

  test("wait while their owner is suspended, or while somebody reads them", async () => {
    const file = await upload(crypto.randomUUID());
    const status = (value: "active" | "suspended") => db.update(schema.users).set({ status: value }).where(eq(schema.users.id, shop.userId));
    await status("suspended");
    expect(await run()).toEqual(NOTHING);
    await status("active");
    await db.update(schema.files).set({ claimedUntil: ago(-0.01) }).where(eq(schema.files.id, file.id));
    expect(await run()).toEqual(NOTHING);
    await db.update(schema.files).set({ claimedUntil: ago(1) });
    expect(await run()).toEqual({ ...NOTHING, adopted: 1 });
  });
});

describe("a closed account", () => {
  const close = (hours: number | null, id = shop.businessId) =>
    db.update(schema.businesses).set({ deleteAfter: hours === null ? null : ago(hours) }).where(eq(schema.businesses.id, id));

  test("is deleted with its files once its time has come", async () => {
    const gone = await addFullBusiness(db, "gone");
    files.stored.set(`${gone.businessId}/1.jpg`, photo);
    // Of an upload that was begun a second time as another kind of file.
    files.stored.set(`${gone.businessId}/web/no-row-knows.jpg`, photo);
    // Came before we knew whose it was.
    await db.insert(schema.inboundEvents).values({ channel: "line", externalId: "early", senderId: "gone-user" });
    await db.update(schema.invites).set({ name: "สมชาย", contact: "081", userId: gone.userId }).where(eq(schema.invites.code, "gone-code"));
    files.stored.set(`${shop.businessId}/web/stays.jpg`, photo);
    await close(-1, gone.businessId);
    expect(await run()).toEqual(NOTHING);
    await close(1, gone.businessId);
    expect(await run()).toEqual({ ...NOTHING, closed: 1 });

    expect([...files.stored.keys()]).toEqual([`${shop.businessId}/web/stays.jpg`]);
    expect(await db.select().from(schema.businesses)).toMatchObject([{ id: shop.businessId }]);
    expect(await db.$count(schema.users, eq(schema.users.id, gone.userId))).toBe(0);
    expect(await db.$count(schema.inboundEvents)).toBe(0);
    expect(await db.select().from(schema.invites).where(eq(schema.invites.code, "gone-code"))).toMatchObject([
      { name: null, contact: null, userId: null, businessId: null, usedAt: expect.any(Date) },
    ]);
    expect(await db.$count(schema.aiUsage, eq(schema.aiUsage.model, "gone-model"))).toBe(1);
  });

  test("cannot be deleted before that, or by somebody else", async () => {
    const other = await addBusiness(db, "other");
    const remove = (asked: string, scope = asked) =>
      withScope(db, { businessId: scope }, (tx) => tx.execute(sql`select private.delete_business(${asked}::uuid)`));
    await expect(remove(shop.businessId)).rejects.toThrow("42501");
    await close(-1);
    await expect(remove(shop.businessId)).rejects.toThrow("42501");
    await close(1);
    await expect(remove(shop.businessId, other.businessId)).rejects.toThrow("42501");
    await remove(shop.businessId);
    expect(await db.$count(schema.businesses, eq(schema.businesses.id, shop.businessId))).toBe(0);
  });

  test("takes nothing new while it waits", async () => {
    await close(-24);
    await expect(
      withScope(db, { userId: shop.userId }, (tx) =>
        tx.insert(schema.transactions).values({
          businessId: shop.businessId, status: "saved", direction: "expense", docDate: "2026-12-24", description: "x",
          categoryId: shop.expenseCategoryId, total: 1, sourceChannel: "web", sourceMessageId: "x",
        }),
      ),
    ).rejects.toThrow("42501");
  });
});

test("only the timer learns which businesses have something to do", async () => {
  await addTransaction(db, shop, { deletedAt: ago(DAYS_30 + 1) });
  const ask = (scope: Parameters<typeof withScope>[1]) =>
    withScope(db, scope, async (tx) => ((await tx.execute(sql`select * from private.businesses_with_chores()`)) as unknown as { rows: unknown[] }).rows);
  expect(await ask({ userId: shop.userId })).toEqual([]);
  expect(await ask({ businessId: shop.businessId })).toEqual([]);
  expect(await ask({ queue: true })).toHaveLength(1);
});
