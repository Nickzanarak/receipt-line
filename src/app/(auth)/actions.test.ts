import { beforeEach, expect, test, vi } from "vitest";
import { createInvite } from "@/accounts/invites";
import { POLICY_VERSIONS } from "@/accounts/policies";
import { findActor } from "@/auth/actor";
import { openSession, SESSION_COOKIE, type Session, sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { createTestDb } from "../../../tests/helpers/db";

const db = await createTestDb();
const jar = new Map<string, string>();
vi.mock("@/db/client", () => ({ getDb: () => db }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: ({ name, value }: { name: string; value: string }) => jar.set(name, value),
  }),
}));
// Like the real one, it never returns.
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`);
  },
}));
const { submitSignUp } = await import("@/app/(auth)/sign-up/actions");
const { submitWaiting } = await import("@/app/(auth)/waiting/actions");

const come = async (session: Session) => {
  const { name, value } = await sessionCookie(session);
  jar.set(name, value);
};
let people = 0;
let log: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  jar.clear();
  await come({ identity: { channel: "line", externalId: `U${++people}`, name: null } });
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  log.mockClear();
});

const EMPTY = { values: {}, fields: {} };
const send = (action: typeof submitSignUp, values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return action(EMPTY, data);
};
const signUpForm = async () => ({
  code: await createInvite(db),
  name: "มาลี มีสุข",
  businessName: "ร้านกาแฟมาลี",
  vat: "yes",
  taxId: "0105561234560",
  ...POLICY_VERSIONS,
});
const waitingForm = { name: "มาลี มีสุข", contact: "081-234-5678" };

test("whoever signs up is logged in to their new business", async () => {
  await expect(send(submitSignUp, await signUpForm())).rejects.toThrow("goes to /app");
  const session = await openSession(jar.get(SESSION_COOKIE));
  if (!session || !("userId" in session)) throw new Error("not logged in");
  expect(await findActor(db, session.userId)).toMatchObject({ businessName: "ร้านกาแฟมาลี" });
});

test("a wrong code is explained, and nothing that was typed is lost", async () => {
  const form = { ...(await signUpForm()), code: "ABCDE-FGHJK" };
  expect(await send(submitSignUp, form)).toEqual({ values: form, fields: { code: expect.any(String) } });
  expect(await openSession(jar.get(SESSION_COOKIE))).toHaveProperty("identity");
});

test("nobody accepts a text that is not on the site any more, or none", async () => {
  const form = await signUpForm();
  expect((await send(submitSignUp, { ...form, terms: "draft-0" })).fields).toEqual({ terms: expect.stringContaining("ฉบับใหม่") });
  const { privacy, ...rest } = form;
  expect(privacy).toBe(POLICY_VERSIONS.privacy);
  expect((await send(submitSignUp, rest)).fields).toEqual({ privacy: expect.stringContaining("ต้องยอมรับ") });
  expect(await db.$count(schema.consents)).toBe(2);
});

test("somebody without a code gets on the waiting list", async () => {
  expect(await send(submitWaiting, waitingForm)).toMatchObject({ done: true, fields: {} });
  expect(await db.select().from(schema.invites)).toContainEqual(expect.objectContaining(waitingForm));
});

test("nobody can send a form without having logged in", async () => {
  jar.clear();
  const before = await db.$count(schema.users);
  await expect(send(submitSignUp, await signUpForm())).rejects.toThrow("goes to /login");
  await expect(send(submitWaiting, waitingForm)).rejects.toThrow("goes to /login");
  expect(await db.$count(schema.users)).toBe(before);
});

test("when the database fails, the form stays and the log says nothing about the person", async () => {
  await db.$client.exec(`
    create function break_off() returns trigger language plpgsql as $$ begin raise 'broken %', new; end $$;
    create trigger break_off before insert on users for each row execute function break_off();`);
  const form = await signUpForm();
  const results = [await send(submitSignUp, form), await send(submitWaiting, waitingForm)];
  await db.$client.exec("drop trigger break_off on users; drop function break_off");

  expect(results).toEqual([
    { values: form, fields: {}, problem: expect.any(String) },
    { values: waitingForm, fields: {}, problem: expect.any(String) },
  ]);
  expect(log.mock.calls).toEqual([
    ["sign-up failed", "DatabaseError", "P0001"],
    ["waiting list failed", "DatabaseError", "P0001"],
  ]);
});
