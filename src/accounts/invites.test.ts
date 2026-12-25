import { expect, test } from "vitest";
import { createInvite, normalizeCode } from "@/accounts/invites";
import * as schema from "@/db/schema";
import { createTestDb } from "../../tests/helpers/db";

const db = await createTestDb();

test("new codes are different, hard to guess and easy to read out", async () => {
  const codes = await Promise.all(Array.from({ length: 50 }, () => createInvite(db)));
  expect(new Set(codes).size).toBe(50);
  for (const code of codes) expect(code).toMatch(/^[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/);

  const rows = await db.select().from(schema.invites);
  expect(rows.map((row) => row.code).sort()).toEqual(codes.map(normalizeCode).sort());
  expect(rows.every((row) => row.usedAt === null && row.businessId === null)).toBe(true);
});

test.each(["ABCDE-FGHJK", "abcde fghjk", " AbCdE—fGhJk\n", "ABCDEFGHJK"])(
  "it does not matter how somebody types %j",
  (typed) => {
    expect(normalizeCode(typed)).toBe("ABCDEFGHJK");
  },
);
