import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_CATEGORIES } from "@/accounts/default-categories";
import { createInvite, normalizeCode } from "@/accounts/invites";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { isWaiting, joinWaitingList, signUp } from "@/accounts/sign-up";
import { findActor, sessionFor } from "@/auth/actor";
import type { Identity } from "@/auth/session";
import * as schema from "@/db/schema";
import { withScope } from "@/db/scope";
import { createTestDb, type TestDb } from "../../tests/helpers/db";

const db: TestDb = await createTestDb();
let people = 0;
const someone = (): Identity => ({ channel: "line", externalId: `U${++people}`, name: "LINE name" });
let code: string;
beforeEach(async () => {
  code = await createInvite(db);
});

const form = (change: Record<string, string | undefined> = {}) => ({
  code,
  name: " มาลี มีสุข ",
  businessName: "ร้านกาแฟมาลี",
  businessType: "ร้านอาหาร/เครื่องดื่ม",
  vat: "yes",
  taxId: "",
  ...POLICY_VERSIONS,
  ...change,
});

/** How many rows there are of everything that a sign-up makes. */
const counts = async () => ({
  users: await db.$count(schema.users),
  identities: await db.$count(schema.userIdentities),
  businesses: await db.$count(schema.businesses),
  memberships: await db.$count(schema.memberships),
  categories: await db.$count(schema.categories),
  consents: await db.$count(schema.consents),
  usedCodes: await db.$count(schema.invites, sql`used_at is not null`),
});
const inviteOf = async (typed: string) => {
  const [row] = await db.select().from(schema.invites).where(eq(schema.invites.code, normalizeCode(typed)));
  return row;
};

describe("signing up", () => {
  test("makes the person, the business and everything it starts with", async () => {
    const identity = someone();
    const result = await signUp(db, identity, form({ taxId: "๐-1055-61234-56-0" }));
    if (!result.ok) throw new Error(JSON.stringify(result));
    const { userId } = result;

    expect(await sessionFor(db, identity)).toEqual({ userId });
    const actor = await findActor(db, userId);
    expect(actor).toMatchObject({ businessName: "ร้านกาแฟมาลี", suspended: false });
    const businessId = actor!.businessId;

    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
    expect(user.name).toBe("มาลี มีสุข");
    const [business] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, businessId));
    expect(business).toMatchObject({
      type: "ร้านอาหาร/เครื่องดื่ม",
      vatRegistered: true,
      taxId: "0105561234560",
      monthlyQuota: 100,
      status: "active",
    });
    const categories = await withScope(db, { userId }, (tx) =>
      tx.select().from(schema.categories).orderBy(schema.categories.direction, schema.categories.position),
    );
    const named = (direction: "expense" | "income") =>
      categories.filter((c) => c.direction === direction).map((c) => c.name);
    expect({ expense: named("expense"), income: named("income") }).toEqual(DEFAULT_CATEGORIES);
    const consents = await db.select().from(schema.consents).where(eq(schema.consents.userId, userId));
    expect(Object.fromEntries(consents.map((c) => [c.document, c.version]))).toEqual(POLICY_VERSIONS);
    expect(await inviteOf(code)).toMatchObject({ businessId, usedAt: expect.any(Date) });
  });

  test("works without what is optional", async () => {
    const result = await signUp(db, someone(), form({ businessType: "", taxId: undefined, vat: "no" }));
    if (!result.ok) throw new Error(JSON.stringify(result));
    const { businessId } = (await findActor(db, result.userId))!;
    const [business] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, businessId));
    expect(business).toMatchObject({ type: null, vatRegistered: false, taxId: null });
  });

  test("keeps names as people see them, so that they match those on slips", async () => {
    const result = await signUp(db, someone(), form({ name: "\ufeffมา\u200bลี \u0000 มีสุข", businessName: "Cafe\u0301" }));
    if (!result.ok) throw new Error(JSON.stringify(result));
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, result.userId));
    expect(user.name).toBe("มาลี มีสุข");
    expect(await findActor(db, result.userId)).toMatchObject({ businessName: "Caf\u00e9" });
  });

  test("makes a second tap of the same person wait for the first", async () => {
    // One connection cannot show the waiting itself, only the lock it waits for.
    const locks = await withScope(db, { identity: someone() }, async (tx) => {
      await tx.execute(sql`select private.join_waiting_list('x', 'x')`);
      return tx.$count(sql`pg_locks`, sql`locktype = 'advisory' and granted`);
    });
    expect(locks).toBe(1);
    await db.delete(schema.invites).where(sql`code is null`);
  });

  test("is not possible with a code that is unknown or already used", async () => {
    await signUp(db, someone(), form());
    const before = await counts();
    expect(await signUp(db, someone(), form())).toEqual({ ok: false, problem: "code_used" });
    expect(await signUp(db, someone(), form({ code: "ABCDE-FGHJK" }))).toEqual({
      ok: false,
      problem: "code_unknown",
    });
    expect(await counts()).toEqual(before);
  });

  test("twice, by a double tap or later with another code, opens the same business", async () => {
    const identity = someone();
    const [first, second] = await Promise.all([signUp(db, identity, form()), signUp(db, identity, form())]);
    expect(first).toMatchObject({ ok: true });
    expect(second).toEqual(first);

    const before = await counts();
    const another = await createInvite(db);
    expect(await signUp(db, identity, form({ code: another }))).toEqual(first);
    expect(await counts()).toEqual(before);
    expect(await inviteOf(another)).toMatchObject({ usedAt: null });
  });

  test("that breaks off halfway leaves nothing behind, and the code still works", async () => {
    const identity = someone();
    const before = await counts();
    await db.$client.exec(`
      create function break_off() returns trigger language plpgsql as $$ begin raise 'broken'; end $$;
      create trigger break_off before insert on consents for each row execute function break_off();`);
    await expect(signUp(db, identity, form())).rejects.toThrow();
    await db.$client.exec("drop trigger break_off on consents; drop function break_off");
    expect(await counts()).toEqual(before);
    expect(await signUp(db, identity, form())).toMatchObject({ ok: true });
  });

  test.each<[string, Record<string, string | undefined>, string[]]>([
    ["no terms", { terms: undefined }, ["terms"]],
    ["no privacy policy", { privacy: undefined }, ["privacy"]],
    ["a blank name", { name: "  " }, ["name"]],
    ["names that nobody can see", { name: "\u200b", businessName: "\u0000 -" }, ["name", "businessName"]],
    ["no business", { businessName: "" }, ["businessName"]],
    ["no code", { code: " - " }, ["code"]],
    ["no answer about VAT", { vat: undefined }, ["vat"]],
    ["a wrong tax ID", { taxId: "0105561234568" }, ["taxId"]],
    ["half a tax ID", { taxId: "01055" }, ["taxId"]],
    ["a kind of business we do not offer", { businessType: "x" }, ["businessType"]],
    ["an endless name", { name: "ก".repeat(101), businessName: "ก".repeat(201) }, ["name", "businessName"]],
    ["nothing at all", Object.fromEntries(Object.keys(form()).map((key) => [key, undefined])), [
      "code", "name", "businessName", "vat", "terms", "privacy",
    ]],
  ])("needs a proper form: %s", async (_, change, wrong) => {
    const before = await counts();
    const result = await signUp(db, someone(), form(change));
    if (result.ok || result.problem !== "invalid") throw new Error(JSON.stringify(result));
    expect(Object.keys(result.fields).sort()).toEqual([...wrong].sort());
    expect(await counts()).toEqual(before);
  });

  test("is only possible for the person who logged in", async () => {
    const calls = [
      sql`select private.sign_up(${normalizeCode(code)}, 'x', 'x', null, false, null, '{}', '{}')`,
      sql`select private.join_waiting_list('x', 'x')`,
    ];
    for (const scope of [{ userId: crypto.randomUUID() }, { businessId: crypto.randomUUID() }]) {
      for (const call of calls) {
        const attempt = withScope(db, scope, (tx) => tx.execute(call));
        await expect(attempt).rejects.toMatchObject({ code: "42501" });
      }
    }
    expect(await inviteOf(code)).toMatchObject({ usedAt: null });
  });
});

test("the app can call what it needs, but not the helpers behind them", async () => {
  const { rows } = await db.execute(sql`
    select proname as name from pg_proc
    where pronamespace = 'private'::regnamespace and has_function_privilege('app', oid, 'execute')
    order by proname`);
  const names = rows.map((row) => row.name as string);
  // Those for the owner of the service ask who it is, see owner.test.ts and alerts.test.ts.
  const forService = /^(service_|is_service_owner$|ai_alert|ai_outage_due$|is_ai_budget_used$)/;
  expect(names).not.toContain("ai_budget_today");
  expect(names).not.toContain("require_service_owner");
  expect(names.filter((name) => !forService.test(name))).toEqual([
    "allowed_business_ids",
    // These two refuse whoever is not our timer, see purge.test.ts.
    "businesses_with_chores",
    "current_user_id",
    "delete_business",
    "is_waiting",
    "join_waiting_list",
    // So do these, see remind.test.ts.
    "monthly_entries_due",
    "reminders_due",
    "sign_up",
  ]);
});

describe("the waiting list", () => {
  const waiting = () => db.select().from(schema.invites).where(sql`code is null`);

  test("has everybody once, with what they told us last", async () => {
    const identity = someone();
    expect(await isWaiting(db, identity)).toBe(false);
    expect(await joinWaitingList(db, identity, { name: "A", contact: "081-234-5678" })).toEqual({ ok: true });
    expect(await isWaiting(db, identity)).toBe(true);
    expect(await isWaiting(db, someone())).toBe(false);
    expect(await joinWaitingList(db, identity, { name: " B ", contact: " b@example.com " })).toEqual({ ok: true });
    expect(await waiting()).toMatchObject([{ name: "B", contact: "b@example.com", usedAt: null, businessId: null }]);
    expect(await sessionFor(db, identity)).toEqual({ identity });

    const result = await signUp(db, identity, form());
    expect(result).toMatchObject({ ok: true });
    expect(await waiting()).toEqual([]);
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, (result as { userId: string }).userId));
    expect(user.name).toBe("มาลี มีสุข");

    await joinWaitingList(db, identity, { name: "again", contact: "0812345678" });
    expect(await waiting()).toEqual([]);
  });

  describe("is left with name and contact, as the policy says,", () => {
    const wait = async (invite: string | null) => {
      const identity = someone();
      await joinWaitingList(db, identity, { name: "A", contact: "081-234-5678" });
      const [row] = await db.update(schema.invites).set({ code: invite }).where(eq(schema.invites.contact, "081-234-5678")).returning();
      return { identity, userId: row.userId! };
    };
    const contacts = () => db.$count(schema.invites, sql`contact is not null or name is not null`);

    test("by whoever signs up with the code that they were given", async () => {
      const { identity } = await wait("WAITEDFOR2");
      expect(await signUp(db, identity, form({ code: "WAITED-FOR2" }))).toMatchObject({ ok: true });
      expect(await contacts()).toBe(0);
      expect(await inviteOf("WAITEDFOR2")).toMatchObject({ usedAt: expect.any(Date), businessId: expect.any(String) });
    });

    test("by whoever signs up with another code, and theirs opens nothing any more", async () => {
      const { identity } = await wait("WAITEDFOR3");
      expect(await signUp(db, identity, form())).toMatchObject({ ok: true });
      expect(await contacts()).toBe(0);
      expect(await inviteOf("WAITEDFOR3")).toBeUndefined();
    });

    test("by whoever passed their code on", async () => {
      const { userId } = await wait("WAITEDFOR4");
      expect(await signUp(db, someone(), form({ code: "WAITEDFOR4" }))).toMatchObject({ ok: true });
      expect(await contacts()).toBe(0);
      expect(await db.$count(schema.users, eq(schema.users.id, userId))).toBe(0);
    });
  });

  test("needs a name and a way to reach somebody", async () => {
    const result = await joinWaitingList(db, someone(), { name: "", contact: " " });
    expect(result).toMatchObject({ ok: false, fields: { name: expect.any(String), contact: expect.any(String) } });
    expect(await waiting()).toEqual([]);
  });

  test.each(["x", "081", "มาลี", "a@b", "12345678"])("refuses %j, which nobody can call or write to", async (contact) => {
    const result = await joinWaitingList(db, someone(), { name: "A", contact });
    expect(result).toMatchObject({ ok: false, fields: { contact: expect.any(String) } });
  });

  test.each(["02 123 4567", "๐๘๑-๒๓๔-๕๖๗๘", "+66 81 234 5678", "a.b@example.co.th", "LINE หรือโทร 0812345678"])(
    "takes %j",
    async (contact) => {
      expect(await joinWaitingList(db, someone(), { name: "A", contact })).toEqual({ ok: true });
    },
  );
});
