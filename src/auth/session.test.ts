import { afterEach, expect, test, vi } from "vitest";
import { openSession, type Session, sessionCookie } from "@/auth/session";
import { signed } from "@/auth/signed";

const person: Session = { userId: "3f2b8c1e-5d7a-4c3b-9e21-0a1b2c3d4e5f" };
const newcomer: Session = { identity: { channel: "line", externalId: "U1", name: "มาลี" } };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test.each([[person], [newcomer]])("remembers %j", async (session) => {
  expect(await openSession((await sessionCookie(session)).value)).toEqual(session);
});

test("the cookie is out of reach for scripts and other sites", async () => {
  expect(await sessionCookie(person)).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
});

test("a changed cookie is refused", async () => {
  const { value } = await sessionCookie(person);
  const [head, , signature] = value.split(".");
  const other = Buffer.from(JSON.stringify({ value: { userId: crypto.randomUUID() } })).toString("base64url");
  const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${other}.`;
  for (const forged of [`${head}.${other}.${signature}`, unsigned, "x", "", undefined]) {
    expect(await openSession(forged)).toBeNull();
  }
});

test("a cookie signed with another secret is refused", async () => {
  vi.stubEnv("SESSION_SECRET", "a".repeat(32));
  const { value } = await sessionCookie(person);
  vi.stubEnv("SESSION_SECRET", "b".repeat(32));
  expect(await openSession(value)).toBeNull();
});

test("something we signed for another purpose is not a session", async () => {
  expect(await openSession(await signed("line-login", person, 600))).toBeNull();
});

test("ends after 30 days", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-25T00:00:00Z") });
  const { value } = await sessionCookie(person);
  vi.setSystemTime(new Date("2027-01-23T23:59:00Z"));
  expect(await openSession(value)).toEqual(person);
  vi.setSystemTime(new Date("2027-01-24T00:01:00Z"));
  expect(await openSession(value)).toBeNull();
});

test("a server without a proper secret does not start handing out sessions", async () => {
  vi.stubEnv("NODE_ENV", "production");
  for (const secret of ["", "short"]) {
    vi.stubEnv("SESSION_SECRET", secret);
    await expect(sessionCookie(person)).rejects.toThrow("SESSION_SECRET");
  }
});
