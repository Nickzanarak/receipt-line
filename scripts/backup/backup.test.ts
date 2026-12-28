import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { businesses, files, serviceSettings, transactions, users } from "@/db/schema";
import { addBusiness, addTransaction, createTestDb, type TestBusiness, type TestDb } from "../../tests/helpers/db";
import { memoryFiles } from "../../tests/helpers/files";
import { backUp } from "./backup";
import { checkCopy, restore, restorePictures } from "./restore";

// Several databases are made in one test, which takes a while on a busy computer.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const DAY = 24 * 60 * 60 * 1000;
const NIGHT = new Date("2026-12-28T21:30:00Z");
const after = (days: number) => new Date(NIGHT.getTime() + days * DAY);

let db: TestDb;
let shop: TestBusiness;
let bills: ReturnType<typeof memoryFiles>;
let store: ReturnType<typeof memoryFiles> ;
beforeEach(async () => {
  db = await createTestDb();
  shop = await addBusiness(db, "ร้านทดสอบ");
  bills = memoryFiles();
  store = memoryFiles();
});
const copies = () => ({ ...store, put: (path: string, bytes: Uint8Array) => store.put(path, bytes, "") });
const fine = async () => ({ problems: [] as string[] });
const run = (now = NIGHT, check: Parameters<typeof backUp>[0]["check"] = fine) => backUp({ db, files: bills, store: copies(), check, now, waitMs: 1 });
const problemsNoted = async () => (await db.select().from(serviceSettings))[0].backupProblems;
const kept = (folder: string) => [...store.stored.keys()].filter((path) => path.startsWith(`${folder}/`)).sort();

async function addBill(content: string, { hasEntry = true } = {}) {
  const bytes = new TextEncoder().encode(content);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const storagePath = `${shop.businessId}/${content}.jpg`;
  const [file] = await db
    .insert(files)
    .values({ businessId: shop.businessId, storagePath, sha256, mediaType: "image/jpeg", sizeBytes: bytes.length })
    .returning();
  await bills.put(storagePath, bytes, "image/jpeg");
  if (hasEntry) await addTransaction(db, shop, { fileId: file.id });
  return {
    storagePath,
    copy: `bills/${shop.businessId}/${sha256}`,
    remove: async () => {
      await db.delete(transactions).where(eq(transactions.fileId, file.id));
      await db.delete(files).where(eq(files.id, file.id));
      await bills.remove([storagePath]);
    },
  };
}

describe("every night", () => {
  test("copies what is new, and says when", async () => {
    const [one, two] = [await addBill("one"), await addBill("two")];
    expect(await run()).toMatchObject({ pictures: 2, copied: 2, removed: 0, problems: [] });
    expect(kept("bills")).toEqual([one.copy, two.copy].sort());
    const three = await addBill("three");
    expect(await run(after(1))).toMatchObject({ pictures: 3, copied: 1, removed: 0 });
    expect(kept("bills")).toContain(three.copy);
    expect(kept("database")).toHaveLength(2);
    expect((await db.select().from(serviceSettings))[0]).toMatchObject({ backedUpAt: after(1), backupProblems: 0 });
  });

  test("forgets after seven days what was deleted, and not before", async () => {
    const [gone, stays] = [await addBill("gone"), await addBill("stays")];
    await run();
    await gone.remove();
    for (let day = 1; day <= 7; day++) await run(after(day));
    expect(kept("bills")).toContain(gone.copy);
    await run(after(8));
    expect(kept("bills")).toEqual([stays.copy]);
    expect(kept("database")).toHaveLength(8);
  });

  test("keeps the last copy however old it is, when no new one can be made", async () => {
    await addBill("one");
    await run();
    const before = [...store.stored.keys()];
    await db.delete(businesses);
    await db.delete(users);
    await expect(run(after(30))).rejects.toThrow("empty");
    expect([...store.stored.keys()]).toEqual(before);
    expect((await db.select().from(serviceSettings))[0].backedUpAt).toEqual(NIGHT);
  });

  test("of a service that has nobody yet is a copy like any other", async () => {
    db = await createTestDb();
    expect(await run()).toMatchObject({ pictures: 0, problems: [] });
    expect(kept("database")).toHaveLength(1);
  });

  test("says which pictures are missing or damaged, and copies the rest", async () => {
    const [missing, damaged, fine] = [await addBill("missing"), await addBill("damaged"), await addBill("fine")];
    await bills.remove([missing.storagePath]);
    await bills.put(damaged.storagePath, new TextEncoder().encode("something else"), "image/jpeg");
    const { copied, problems } = await run();
    expect(copied).toBe(1);
    expect(problems).toHaveLength(2);
    expect(kept("bills")).toEqual([fine.copy]);
    expect((await db.select().from(serviceSettings))[0].backupProblems).toBe(2);
  });

  test("does not call it a problem when a customer deletes a bill meanwhile", async () => {
    const bill = await addBill("deleted meanwhile");
    const get = bills.get;
    bills.get = async (path) => {
      await bill.remove();
      return get(path);
    };
    expect(await run()).toMatchObject({ copied: 0, problems: [] });
  });

  test("copies the entries and the other pictures when the storage cannot hand out one", async () => {
    const [bad, good, moody] = [await addBill("bad"), await addBill("good"), await addBill("moody")];
    const get = bills.get;
    let tries = 0;
    bills.get = async (path) => {
      if (path === bad.storagePath || (path === moody.storagePath && ++tries < 3)) throw new Error("down");
      return get(path);
    };
    expect(await run()).toMatchObject({ copied: 2, problems: ["a picture could not be copied"] });
    expect(kept("bills")).toEqual([good.copy, moody.copy].sort());
    expect(kept("database")).toHaveLength(1);
    expect(await problemsNoted()).toBe(1);
  });

  test("does not call an upload a problem that nobody finished", async () => {
    const upload = await addBill("never came", { hasEntry: false });
    await bills.remove([upload.storagePath]);
    expect(await run()).toMatchObject({ copied: 0, problems: [] });
    expect((await checkCopy({ db: await createTestDb(), store: copies() })).problems).toEqual([]);
    expect((await restore({ ...(await target()), store: copies() })).problems).toEqual([]);
  });

  test("removes nothing, and tells the owner, when the new copy cannot be brought back", async () => {
    const gone = await addBill("gone");
    await run();
    await gone.remove();
    const { problems } = await run(after(30), () => Promise.reject(new Error("other migrations")));
    expect(problems).toEqual(["the copy could not be brought back (other migrations)"]);
    expect(kept("bills")).toEqual([gone.copy]);
    expect(kept("database")).toHaveLength(2);
    expect(await problemsNoted()).toBe(1);
  });

  test("tells the owner of damage in the copy", async () => {
    const bill = await addBill("one");
    await run();
    await store.put(bill.copy, new Uint8Array([1]), "");
    const check = async () => checkCopy({ db: await createTestDb(), store: copies() });
    expect((await run(after(1), check)).problems).toEqual(["a picture is damaged in the copy"]);
    expect(await problemsNoted()).toBe(1);
  });

  test("removes no picture while one of the kept copies cannot be read", async () => {
    const gone = await addBill("gone");
    await run();
    await gone.remove();
    await store.put(kept("database")[0].replace("2026-12-28", "2027-01-04"), new Uint8Array([1, 2, 3]), "");
    const { problems } = await run(after(9));
    expect(problems).toHaveLength(1);
    expect(kept("bills")).toEqual([gone.copy]);
  });
});

const target = async () => ({ files: memoryFiles(), db: await createTestDb(), waitMs: 1 });

describe("bringing it back", () => {
  test("goes on where a lost connection stopped it", async () => {
    const [one, two] = [await addBill("one"), await addBill("two")];
    await run();
    const into = await target();
    const put = into.files.put;
    into.files.put = async (path, ...rest) => {
      if (path === two.storagePath) throw new Error("down");
      return put(path, ...rest);
    };
    expect(await restore({ ...into, store: copies() })).toMatchObject({ broughtBack: 1, problems: [expect.stringContaining("restore-pictures")] });
    expect([...into.files.stored.keys()]).toEqual([one.storagePath]);
    into.files.put = put;
    expect(await restorePictures({ ...into, store: copies() })).toEqual({ pictures: 2, broughtBack: 1, problems: [] });
    expect(into.files.stored.size).toBe(2);
    expect(await restorePictures({ ...into, store: copies() })).toEqual({ pictures: 2, broughtBack: 0, problems: [] });
  });

  test("gives an empty service the entries and the pictures of the last copy", async () => {
    const one = await addBill("one");
    await run();
    const two = await addBill("two");
    await run(after(1));
    const into = await target();
    expect(await restore({ ...into, store: copies() })).toMatchObject({ pictures: 2, problems: [] });
    expect(new Set(into.files.stored.keys())).toEqual(new Set([one.storagePath, two.storagePath]));
    expect(into.files.stored.get(one.storagePath)).toEqual(bills.stored.get(one.storagePath));
    expect(await into.db.select().from(transactions)).toEqual(await db.select().from(transactions));
  });

  test("can take an older one", async () => {
    const one = await addBill("one");
    await run();
    await addBill("two");
    await run(after(1));
    const into = await target();
    await restore({ ...into, store: copies(), from: kept("database")[0] });
    expect([...into.files.stored.keys()]).toEqual([one.storagePath]);
  });

  test("writes no picture when the database is refused, and says so when there is no copy", async () => {
    await addBill("one");
    await run();
    const into = await target();
    await addBusiness(into.db, "a customer");
    await expect(restore({ ...into, store: copies() })).rejects.toThrow("not empty");
    expect(into.files.stored.size).toBe(0);
    store.stored.clear();
    await expect(restore({ ...(await target()), store: copies() })).rejects.toThrow("no copy");
  });

  test("says which pictures are missing or damaged in the copy", async () => {
    const [missing, damaged] = [await addBill("missing"), await addBill("damaged")];
    await run();
    await store.remove([missing.copy]);
    await store.put(damaged.copy, new Uint8Array([1]), "");
    const into = await target();
    expect((await restore({ ...into, store: copies() })).problems).toHaveLength(2);
    expect(into.files.stored.size).toBe(0);
  });
});

describe("trying a copy without touching anything", () => {
  test("says how much is in it, and what is not", async () => {
    const one = await addBill("one");
    await addBill("two");
    await run();
    expect(await checkCopy({ db: await createTestDb(), store: copies() })).toMatchObject({ pictures: 2, problems: [] });
    await store.remove([one.copy]);
    expect((await checkCopy({ db: await createTestDb(), store: copies() })).problems).toHaveLength(1);
  });
});
