import { eq } from "drizzle-orm";
import { beforeEach, expect, test } from "vitest";
import { saveSettings, settingsOf } from "@/accounts/settings";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { addBusiness, createTestDb, type TestBusiness } from "../../tests/helpers/db";

const db = await createTestDb();
let shop: TestBusiness;
let other: TestBusiness;
beforeEach(async () => {
  shop = await addBusiness(db, "ร้านมาลี");
  other = await addBusiness(db, "ร้านคนอื่น");
});
const form = (change: Record<string, string> = {}) => ({
  name: " มาลี  มีสุข ",
  businessName: "ร้านกาแฟมาลี",
  businessType: "ค้าขาย",
  vat: "yes",
  taxId: "0-1055-61234-56-0",
  ...change,
});
const save = (values: Record<string, unknown>, who = shop) =>
  withScope(db, { userId: who.userId }, (tx) => saveSettings(tx, who, values));
const read = (who = shop) => withScope(db, { userId: who.userId }, (tx) => settingsOf(tx, who));

test("keeps what was typed, tidied up, and notes the change", async () => {
  expect(await save(form())).toEqual({ ok: true });
  expect(await read()).toEqual({ name: "มาลี มีสุข", businessName: "ร้านกาแฟมาลี", businessType: "ค้าขาย", vat: "yes", taxId: "0105561234560" });
  expect(await read(other)).toMatchObject({ name: "สมชาย ใจดี", businessName: "ร้านคนอื่น", vat: "no", taxId: "" });
  const log = () => db.select().from(schema.auditLog).where(eq(schema.auditLog.businessId, shop.businessId));
  expect(await log()).toMatchObject([
    { action: "change_settings", userId: shop.userId, transactionId: null, changes: { businessName: { from: "ร้านมาลี", to: "ร้านกาแฟมาลี" } } },
  ]);
  // Nothing new, nothing to note.
  await save(form());
  expect(await log()).toHaveLength(1);
});

test("what can be left empty can be emptied again", async () => {
  await save(form());
  expect(await save(form({ businessType: "", vat: "no", taxId: " " }))).toEqual({ ok: true });
  expect(await read()).toMatchObject({ businessType: "", vat: "no", taxId: "" });
});

test("a mistake names its field and changes nothing", async () => {
  expect(await save(form({ taxId: "1234567890123" }))).toEqual({ ok: false, fields: { taxId: expect.any(String) } });
  expect(await save(form({ name: " ", businessName: "\u200b", businessType: "x" }))).toEqual({
    ok: false,
    fields: { name: expect.any(String), businessName: expect.any(String), businessType: expect.any(String) },
  });
  expect(await save({})).toMatchObject({ ok: false });
  expect(await read()).toMatchObject({ businessName: "ร้านมาลี" });
});
