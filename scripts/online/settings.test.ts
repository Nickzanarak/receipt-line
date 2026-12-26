import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { createTestDb } from "../../tests/helpers/db";
import { appAddress, openAppLogin, patiently, readable, siteSettings, withTls } from "./settings";

const db = await createTestDb();
const ADMIN = "postgresql://postgres.abcdefgh:Secret123@aws-1-ap-southeast-1.pooler.supabase.com:5432/postgres";

describe("the address of the running app", () => {
  test("is its own login on the transaction pooler, not the admin's", () => {
    expect(appAddress(ADMIN, "pw")).toBe(
      "postgresql://app.abcdefgh:pw@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres",
    );
  });

  test.each([
    ["nothing", ""],
    ["the password still missing", ADMIN.replace("Secret123", "[YOUR-PASSWORD]")],
    ["the direct connection", "postgresql://postgres:x@db.abcdefgh.supabase.co:5432/postgres"],
    ["the transaction pooler", ADMIN.replace("5432", "6543")],
    ["the login of the app", ADMIN.replace("postgres.abcdefgh", "app.abcdefgh")],
  ])("is refused for %s, without showing the password", (_, address) => {
    let message = "";
    try {
      appAddress(address, "pw");
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("DATABASE_ADMIN_URL");
    expect(message).not.toMatch(/Secret123|a\/b/);
  });
});

test("a password may hold any characters, typed as they are", () => {
  const typed = ADMIN.replace("Secret123", "a/b?c&d,e@f:g");
  expect(decodeURIComponent(new URL(readable(typed)).password)).toBe("a/b?c&d,e@f:g");
  expect(new URL(readable(typed)).hostname).toBe(new URL(ADMIN).hostname);
  expect(appAddress(typed, "pw")).toBe(appAddress(ADMIN, "pw"));
  expect(withTls(typed)).toBe(`${readable(typed)}?sslmode=require`);
  // Somebody who followed Supabase's advice already wrote it this way.
  const encoded = ADMIN.replace("Secret123", "a%2Fb");
  expect(readable(encoded)).toBe(encoded);
  expect(readable("")).toBe("");
});

test("a connection over the internet is always encrypted, one on this computer is not", () => {
  expect(withTls(ADMIN)).toBe(`${ADMIN}?sslmode=require`);
  expect(withTls(`${ADMIN}?sslmode=disable`)).toBe(`${ADMIN}?sslmode=require`);
  expect(withTls("postgres://postgres@127.0.0.1:54329/postgres")).not.toContain("sslmode");
  expect(withTls("")).toBe("");
});

describe("the settings for Vercel", () => {
  const typed = { DATABASE_ADMIN_URL: ADMIN, LINE_LOGIN_CHANNEL_ID: "123" };

  test("never hold the admin's login, and have long random secrets", () => {
    const settings = siteSettings(typed, {});
    expect(Object.keys(settings)).toEqual([
      "DATABASE_URL",
      "SESSION_SECRET",
      "LINE_LOGIN_CHANNEL_ID",
      "LINE_LOGIN_CHANNEL_SECRET",
      "NEXT_PUBLIC_LIFF_ID",
      "LINE_BOT_CHANNEL_ID",
      "LINE_BOT_CHANNEL_SECRET",
      "SUPABASE_URL",
      "SUPABASE_SECRET_KEY",
      "OPENAI_API_KEY",
      "BILL_MODEL",
      "BILL_EFFORT",
      "CRON_SECRET",
    ]);
    expect(settings.SUPABASE_URL).toBe("https://abcdefgh.supabase.co");
    expect(settings.CRON_SECRET).toMatch(/^[0-9a-f]{32,}$/);
    expect(JSON.stringify(settings)).not.toContain("Secret123");
    expect(settings.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(new URL(settings.DATABASE_URL).password.length).toBeGreaterThanOrEqual(32);
    expect(settings.LINE_LOGIN_CHANNEL_ID).toBe("123");
    expect(siteSettings(typed, {}).SESSION_SECRET).not.toBe(settings.SESSION_SECRET);
  });

  test("keep their secrets when they are made again, so nobody is logged out", () => {
    const first = siteSettings(typed, {});
    expect(siteSettings({ ...typed, NEXT_PUBLIC_LIFF_ID: "1-a" }, first)).toEqual({
      ...first,
      NEXT_PUBLIC_LIFF_ID: "1-a",
    });
  });
});

test("the secrets of one project never reach another", () => {
  const other = { DATABASE_ADMIN_URL: ADMIN.replace("abcdefgh", "zyxwvuts") };
  expect(() => siteSettings(other, siteSettings({ DATABASE_ADMIN_URL: ADMIN }, {}))).toThrow(".env.vercel");
});

test("the app can log in afterwards, but still cannot skip the rules", async () => {
  await openAppLogin(db, "0123456789abcdef", { replace: true });
  const { rows } = await db.execute(
    sql`select rolcanlogin, rolbypassrls, rolsuper from pg_roles where rolname = 'app'`,
  );
  expect(rows).toEqual([{ rolcanlogin: true, rolbypassrls: false, rolsuper: false }]);
  await expect(openAppLogin(db, "it's")).rejects.toThrow();
});

test("the password of a running site is only replaced on purpose", async () => {
  await db.$client.exec("alter role app nologin");
  await openAppLogin(db, "aaaa");
  await expect(openAppLogin(db, "bbbb")).rejects.toMatchObject({ cause: { message: expect.stringContaining("--new-password") } });
  await openAppLogin(db, "bbbb", { replace: true });
});

describe("a new password that is not known everywhere yet", () => {
  test("is tried again until it works", async () => {
    let calls = 0;
    const login = async () => {
      if (++calls < 3) throw new Error("not yet");
      return "in";
    };
    expect(await patiently(login, { times: 5, waitMs: 1 })).toBe("in");
    expect(calls).toBe(3);
  });

  test("is given up in the end, with the reason", async () => {
    const login = () => Promise.reject(new Error("invalid"));
    await expect(patiently(login, { times: 2, waitMs: 1 })).rejects.toThrow("invalid");
  });
});
