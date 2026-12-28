import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { acceptPolicies, policiesToAccept } from "@/accounts/accept-policies";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { consents } from "@/db/schema";
import { withScope } from "@/db/scope";
import { addBusiness, createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();

test("a new version is asked for until it is accepted, and the old one stays on record", async () => {
  const [mali, chai] = [await addBusiness(db), await addBusiness(db)];
  await db.insert(consents).values([
    { userId: mali.userId, document: "privacy", version: "draft-1" },
    { userId: mali.userId, document: "terms", version: POLICY_VERSIONS.terms },
  ]);
  const asked = ({ userId }: typeof mali) => withScope(db, { userId }, (tx) => policiesToAccept(tx, userId));
  expect(await asked(mali)).toEqual(["privacy"]);

  // A double tap.
  for (let i = 0; i < 2; i++) await withScope(db, { userId: mali.userId }, (tx) => acceptPolicies(tx, mali.userId, { privacy: POLICY_VERSIONS.privacy }));
  expect(await asked(mali)).toEqual([]);
  expect(await db.$count(consents, eq(consents.userId, mali.userId))).toBe(3);
  expect(await asked(chai)).toEqual(["privacy", "terms"]);
});

test("only the versions that were on the screen are noted, and nothing when one of them is old", async () => {
  const { userId } = await addBusiness(db);
  const accept = (shown: object) => withScope(db, { userId }, (tx) => acceptPolicies(tx, userId, shown));
  const noted = async () => (await db.select().from(consents).where(eq(consents.userId, userId))).map(({ document }) => document);
  for (const shown of [{}, { privacy: "draft-0" }, { ...POLICY_VERSIONS, terms: "draft-0" }]) expect(await accept(shown)).toBe(false);
  expect(await noted()).toEqual([]);
  expect(await accept({ terms: POLICY_VERSIONS.terms })).toBe(true);
  expect(await noted()).toEqual(["terms"]);
});

test("nobody accepts for somebody else", async () => {
  const [mali, chai] = [await addBusiness(db), await addBusiness(db)];
  await expect(withScope(db, { userId: mali.userId }, (tx) => acceptPolicies(tx, chai.userId, POLICY_VERSIONS))).rejects.toThrow();
  expect(await db.$count(consents, eq(consents.userId, chai.userId))).toBe(0);
});
