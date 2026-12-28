import { sql } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { createTestDb } from "../../tests/helpers/db";
import {
  adminLogin,
  appAddress,
  liveSettings,
  missingLines,
  openAppLogin,
  patiently,
  readable,
  rehearsalSettings,
  siteSettings,
} from "./settings";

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
  expect(adminLogin(typed)).toMatchObject({ user: "postgres.abcdefgh", password: "a/b?c&d,e@f:g", port: 5432, database: "postgres" });
  // Somebody who followed Supabase's advice already wrote it this way.
  const encoded = ADMIN.replace("Secret123", "a%2Fb");
  expect(readable(encoded)).toBe(encoded);
  expect(readable("")).toBe("");
});

test("migrations go only to a database that shows Supabase's certificate, or to one on this computer", () => {
  for (const address of [ADMIN, `${ADMIN}?sslmode=disable`]) {
    expect(adminLogin(address).ssl).toMatchObject({ rejectUnauthorized: true, ca: expect.stringContaining("BEGIN CERTIFICATE") });
  }
  expect(adminLogin("postgres://postgres@127.0.0.1:54329/postgres").ssl).toBe(false);
  expect(adminLogin("")).toEqual({ url: "" });
});

describe("the settings of the live system", () => {
  const ofTest = { DATABASE_ADMIN_URL: ADMIN, OPENAI_API_KEY: "sk-of-the-test", LINE_BOT_CHANNEL_SECRET: "bot-of-the-test" };
  const live = {
    DATABASE_ADMIN_URL: ADMIN.replaceAll("abcdefgh", "liveproject").replace("Secret123", "Other"),
    OPENAI_API_KEY: "sk-live",
    SUPABASE_SECRET_KEY: "sb_secret_live",
    LINE_LOGIN_CHANNEL_ID: "1",
    LINE_LOGIN_CHANNEL_SECRET: "login-live",
    NEXT_PUBLIC_LIFF_ID: "1-a",
    LINE_BOT_CHANNEL_ID: "2",
    LINE_BOT_CHANNEL_SECRET: "bot-live",
    SITE_ADDRESS: "https://example.co",
    LINE_BOT_BASIC_ID: "@example",
  };

  test("hold the address of the site and of the bot", () => {
    expect(liveSettings(live, {}, ofTest)).toMatchObject({
      SITE_ADDRESS: "https://example.co",
      LINE_BOT_BASIC_ID: "@example",
      SUPABASE_URL: "https://liveproject.supabase.co",
    });
    expect(missingLines("", "live")).toContain("SITE_ADDRESS=");
    expect(missingLines("")).not.toContain("SITE_ADDRESS=");
  });

  test("are refused when one is that of the test site, by name and without showing it", () => {
    const shared = { ...live, DATABASE_ADMIN_URL: ADMIN, OPENAI_API_KEY: "sk-of-the-test" };
    let message = "";
    try {
      liveSettings(shared, {}, ofTest);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/DATABASE_ADMIN_URL, OPENAI_API_KEY$/);
    expect(message).not.toMatch(/sk-|Secret123/);
  });

  test("are refused while something is empty, by name", () => {
    expect(() => liveSettings({ ...live, SITE_ADDRESS: "", LINE_BOT_BASIC_ID: undefined }, {}, ofTest)).toThrow(/: SITE_ADDRESS, LINE_BOT_BASIC_ID$/);
    expect(() => liveSettings({ ...live, SITE_ADDRESS: "example.co" }, {}, ofTest)).toThrow("SITE_ADDRESS");
    for (const LINE_BOT_BASIC_ID of ["example", "@435apwrk"]) {
      expect(() => liveSettings({ ...live, LINE_BOT_BASIC_ID }, {}, ofTest)).toThrow("LINE_BOT_BASIC_ID");
    }
  });

  test("are refused for a database outside Singapore", () => {
    const seoul = { ...live, DATABASE_ADMIN_URL: live.DATABASE_ADMIN_URL.replace("ap-southeast-1", "ap-northeast-2") };
    expect(() => liveSettings(seoul, {}, ofTest)).toThrow("สิงคโปร์");
  });
});

test("a rehearsal has a file of its own, and only takes a project that nobody uses", () => {
  const names = [...missingLines("", "rehearsal").matchAll(/^([A-Z_]+)=/gm)].map((match) => match[1]);
  expect(names).toEqual(["DATABASE_ADMIN_URL", "SUPABASE_SECRET_KEY", "BACKUP_ENDPOINT", "BACKUP_BUCKET", "BACKUP_KEY_ID", "BACKUP_KEY_SECRET"]);
  const empty = { DATABASE_ADMIN_URL: ADMIN.replaceAll("abcdefgh", "rehearsal") };
  const others = [{ DATABASE_ADMIN_URL: ADMIN }, {}];
  expect(rehearsalSettings(empty, {}, others).SUPABASE_URL).toBe("https://rehearsal.supabase.co");
  // Also with another password.
  const live = { DATABASE_ADMIN_URL: ADMIN.replace("Secret123", "Changed") };
  expect(() => rehearsalSettings(live, {}, others)).toThrow("โปรเจกต์ Supabase เปล่า");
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
  expect(() => siteSettings(other, siteSettings({ DATABASE_ADMIN_URL: ADMIN }, {}))).toThrow("อีกโปรเจกต์");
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
  await expect(openAppLogin(db, "bbbb")).rejects.toMatchObject({ cause: { message: expect.stringContaining("npm run online:setup -- new-password") } });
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
