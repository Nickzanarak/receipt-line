import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { loginCookie, openLogin } from "@/app/api/auth/line/login-cookie";
import { openSession, SESSION_COOKIE, sessionCookie } from "@/auth/session";
import * as schema from "@/db/schema";
import { idToken, PEOPLE, startLine } from "../../../../scripts/line/stand-in";
import { addBusiness, createTestDb, type TestBusiness } from "../../../../tests/helpers/db";

const HOME = "https://receipts.example";
const [somchai, mali] = PEOPLE;

const db = await createTestDb();
vi.mock("@/db/client", () => ({ getDb: () => db }));
const { GET: start } = await import("./line/route");
const { GET: callback } = await import("./line/callback/route");
const { POST: liff } = await import("./liff/route");
const { POST: logout } = await import("./logout/route");

let line: Awaited<ReturnType<typeof startLine>>;
let shop: TestBusiness;
beforeAll(async () => {
  line = await startLine(0);
  vi.stubEnv("LINE_STAND_IN_URL", line.url);
  shop = await addBusiness(db);
  await db
    .insert(schema.userIdentities)
    .values({ channel: "line", externalId: somchai.id, userId: shop.userId });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await line.stop();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const goes = (response: Response) => response.headers.get("location")?.replace(HOME, "");
const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .filter((cookie) => !/max-age=0|01 jan 1970/i.test(cookie))
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
const sessionOf = (response: Response) =>
  openSession(cookiesOf(response).match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]*)`))?.[1]);

/** Presses "log in", chooses a person at LINE, and gives the way back to our site. */
async function login({ next = "", choose = "person=0" } = {}) {
  const started = await start(new NextRequest(`${HOME}/api/auth/line${next && `?next=${encodeURIComponent(next)}`}`));
  const atLine = await fetch(`${goes(started)}&${choose}`, { redirect: "manual" });
  return { cookie: cookiesOf(started), back: new URL(atLine.headers.get("location")!) };
}
const comeBack = (back: URL, cookie: string) =>
  callback(new NextRequest(back, { headers: { cookie } }));

describe("logging in on a computer", () => {
  test("brings a known person to the page they wanted", async () => {
    const { back, cookie } = await login({ next: "/app/bills?month=2026-12" });
    const response = await comeBack(back, cookie);
    expect(goes(response)).toBe("/app/bills?month=2026-12");
    expect(await sessionOf(response)).toEqual({ userId: shop.userId });
  });

  test("brings somebody new to the sign-up, with their name", async () => {
    const { back, cookie } = await login({ choose: "person=1" });
    const response = await comeBack(back, cookie);
    expect(goes(response)).toBe("/sign-up");
    expect(await sessionOf(response)).toEqual({
      identity: { channel: "line", externalId: mali.id, name: mali.name },
    });
  });

  test("keeps the secrets of the login where no script and no open network can read them", async () => {
    const started = await start(new NextRequest(`${HOME}/api/auth/line`));
    const { back, cookie } = await login();
    const [answer] = (await comeBack(back, cookie)).headers.getSetCookie().filter((c) => c.startsWith(`${SESSION_COOKIE}=`));
    for (const set of [started.headers.getSetCookie()[0], answer]) {
      expect(set).toMatch(/; Secure/i);
      expect(set).toMatch(/; HttpOnly/i);
      expect(set).toMatch(/; SameSite=lax/i);
    }
  });

  test("goes home when the page they wanted is nonsense", async () => {
    const { back, cookie } = await login({ next: "//" });
    expect(goes(await comeBack(back, cookie))).toBe("/app");
  });

  test("never leads to another site", async () => {
    const { back, cookie } = await login({ next: "https://evil.example" });
    expect(goes(await comeBack(back, cookie))).toBe("/app");
  });

  test("says so when somebody cancels", async () => {
    const { back, cookie } = await login({ choose: "cancel=1" });
    const response = await comeBack(back, cookie);
    expect(goes(response)).toBe("/login?problem=cancelled");
    expect(await sessionOf(response)).toBeNull();
  });

  test("leads somebody new to the waiting list, when that is where they were going", async () => {
    const { back, cookie } = await login({ next: "/waiting", choose: "person=1" });
    expect(goes(await comeBack(back, cookie))).toBe("/waiting");
  });

  test("remembers where they were going when it did not work", async () => {
    const { back, cookie } = await login({ next: "/app/entries?month=2026-12&q=a b", choose: "cancel=1" });
    const [path, query] = goes(await comeBack(back, cookie))!.split("?");
    expect(path).toBe("/login");
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ problem: "cancelled", next: "/app/entries?month=2026-12&q=a%20b" });
  });

  test("does not call it cancelled when LINE reports something else", async () => {
    const { back, cookie } = await login({ choose: "cancel=1" });
    back.searchParams.set("error", "SERVER_ERROR");
    expect(goes(await comeBack(back, cookie))).toBe("/login?problem=line");
  });

  test("refuses an answer to a login that did not start in this browser", async () => {
    const mine = await login();
    const attacker = await login({ choose: "person=1" });
    const changed = new URL(mine.back);
    changed.searchParams.set("state", "guess");
    const noState = new URL(mine.back);
    noState.searchParams.delete("state");
    for (const [back, cookie] of [
      [attacker.back, mine.cookie],
      [changed, mine.cookie],
      [noState, mine.cookie],
      [mine.back, ""],
    ] as const) {
      const response = await comeBack(back, cookie);
      expect(goes(response)).toBe("/login?problem=expired");
      expect(await sessionOf(response)).toBeNull();
    }
  });

  test("refuses a code of another login, even with the right state", async () => {
    const mine = await login();
    const attacker = await login({ choose: "person=1" });
    const mixed = new URL(mine.back);
    mixed.searchParams.set("code", attacker.back.searchParams.get("code")!);
    const response = await comeBack(mixed, mine.cookie);
    expect(goes(response)).toBe("/login?problem=line");
    expect(await sessionOf(response)).toBeNull();
  });

  test("refuses a token that LINE made for another login", async () => {
    const { back, cookie } = await login();
    const mine = await openLogin(cookie.slice(cookie.indexOf("=") + 1));
    const { name, value } = await loginCookie({ ...mine!, nonce: "another" });
    expect(goes(await comeBack(back, `${name}=${value}`))).toBe("/login?problem=line");
  });

  test("works only once per login", async () => {
    const { back, cookie } = await login();
    await comeBack(back, cookie);
    expect(goes(await comeBack(back, cookie))).toBe("/login?problem=line");
  });
});

describe("logging in inside LINE", () => {
  const send = (body: unknown, origin: string | null = HOME) =>
    liff(
      new NextRequest(`${HOME}/api/auth/liff`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(origin ? { origin } : {}) },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );

  test("brings a known person to the page they wanted", async () => {
    const response = await send({ idToken: await idToken(somchai), next: "/app/bills/7" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ next: "/app/bills/7" });
    expect(await sessionOf(response)).toEqual({ userId: shop.userId });
  });

  test("never leads to another site", async () => {
    const response = await send({ idToken: await idToken(somchai), next: "https://evil.example" });
    expect(await response.json()).toEqual({ next: "/app" });
  });

  test("brings somebody new to the sign-up", async () => {
    const response = await send({ idToken: await idToken(mali), next: "/app/bills/7" });
    expect(await response.json()).toEqual({ next: "/sign-up" });
  });

  test("asks to log in again when the token is too old, or only a user ID", async () => {
    for (const bad of [await idToken(somchai, { expiresIn: -60 }), somchai.id]) {
      const response = await send({ idToken: bad });
      expect(response.status).toBe(401);
      expect(await sessionOf(response)).toBeNull();
    }
  });

  test("does not blame the person when LINE cannot be reached", async () => {
    vi.stubEnv("LINE_STAND_IN_URL", "http://127.0.0.1:1");
    const response = await send({ idToken: await idToken(somchai) });
    vi.stubEnv("LINE_STAND_IN_URL", line.url);
    expect(response.status).toBe(502);
  });

  test("answers nonsense and other sites with an error", async () => {
    for (const body of ["{", "null", {}, { idToken: 5 }]) expect((await send(body)).status).toBe(400);
    const token = await idToken(somchai);
    for (const origin of ["https://evil.example", null]) {
      const response = await send({ idToken: token }, origin);
      expect(response.status).toBe(403);
      expect(await sessionOf(response)).toBeNull();
    }
  });
});

describe("logging out", () => {
  const send = async (origin: string) => {
    const { name, value } = await sessionCookie({ userId: shop.userId });
    return logout(
      new NextRequest(`${HOME}/api/auth/logout`, {
        method: "POST",
        headers: { origin, cookie: `${name}=${value}` },
      }),
    );
  };

  test("ends the session", async () => {
    const response = await send(HOME);
    expect(response.status).toBe(303);
    expect(goes(response)).toBe("/login");
    expect(response.headers.getSetCookie().join()).toMatch(
      new RegExp(`${SESSION_COOKIE}=;.*(Max-Age=0|1970)`, "i"),
    );
  });

  test("cannot be done to somebody by another site", async () => {
    const response = await send("https://evil.example");
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
