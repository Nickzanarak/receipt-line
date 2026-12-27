import { eq } from "drizzle-orm";
import { beforeAll, expect, test } from "vitest";
import { findActor, sessionFor } from "@/auth/actor";
import * as schema from "@/db/schema";
import { type Scope, withScope } from "@/db/scope";
import {
  addFullBusiness,
  createTestDb,
  type TestBusiness,
  type TestDb,
  typedExpense,
} from "../../tests/helpers/db";

const db: TestDb = await createTestDb();
let shop: TestBusiness;
const identity = (externalId: string) => ({ channel: "line" as const, externalId, name: "สมชาย" });

beforeAll(async () => {
  shop = await addFullBusiness(db, "shop");
  await addFullBusiness(db, "other");
});

test("a known person reaches their own business", async () => {
  expect(await sessionFor(db, identity("shop-user"))).toEqual({ userId: shop.userId });
  expect(await findActor(db, shop.userId)).toEqual({
    userId: shop.userId,
    businessId: shop.businessId,
    businessName: "shop",
    suspended: false,
    closesOn: null,
  });
});

test("somebody new stays who LINE says they are, until they sign up", async () => {
  const session = { identity: identity("new-user") };
  expect(await sessionFor(db, session.identity)).toEqual(session);
});

test("somebody who is known but has no business can still sign up", async () => {
  const [{ id: userId }] = await db.insert(schema.users).values({ name: "waiting" }).returning();
  await db.insert(schema.userIdentities).values({ channel: "line", externalId: "waiting", userId });
  expect(await sessionFor(db, identity("waiting"))).toEqual({ identity: identity("waiting") });
  expect(await findActor(db, userId)).toBeNull();
});

test("a deleted person is nobody, even with a valid cookie", async () => {
  expect(await findActor(db, crypto.randomUUID())).toBeNull();
});

test.each([
  ["business", schema.businesses, () => shop.businessId],
  ["person", schema.users, () => shop.userId],
] as const)("a suspended %s can read but not add", async (_, table, id) => {
  // A job of ours, such as reading a bill from LINE, asks for the business only.
  const scopes = [{ userId: shop.userId }, { businessId: shop.businessId }];
  const add = (scope: Scope) =>
    withScope(db, scope, async (tx) => {
      await tx.insert(schema.transactions).values(typedExpense(shop));
    });
  const upload = (scope: Scope) =>
    withScope(db, scope, async (tx) => {
      await tx.insert(schema.files).values({
        businessId: shop.businessId,
        storagePath: `${shop.businessId}/${crypto.randomUUID()}.jpg`,
        sha256: crypto.randomUUID().replaceAll("-", "").repeat(2),
        mediaType: "image/jpeg",
        sizeBytes: 1000,
      });
    });
  const read = () =>
    withScope(db, { userId: shop.userId }, (tx) => tx.select().from(schema.transactions));
  const before = await read();
  const setStatus = (status: "active" | "suspended") =>
    db.update(table).set({ status }).where(eq(table.id, id()));

  await setStatus("suspended");
  expect(await findActor(db, shop.userId)).toMatchObject({ suspended: true });
  for (const scope of scopes) {
    await expect(add(scope)).rejects.toMatchObject({ code: "42501" });
    await expect(upload(scope)).rejects.toMatchObject({ code: "42501" });
  }
  expect(await read()).toEqual(before);

  await setStatus("active");
  expect(await findActor(db, shop.userId)).toMatchObject({ suspended: false });
  for (const scope of scopes) {
    await upload(scope);
    await add(scope);
  }
  expect(await read()).toHaveLength(before.length + 2);
});
