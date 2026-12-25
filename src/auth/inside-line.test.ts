import { describe, expect, test, vi } from "vitest";
import { logInInsideLine } from "@/auth/inside-line";

const WEB_LOGIN = { go: "/api/auth/line?next=%2Fapp%2Fbills%2F7" };
const refused = async () => new Response(null, { status: 401 });

function open({
  token = "token" as string | null,
  inApp = true,
  secondTry = false,
  init = async () => {},
  answer = async (): Promise<Response> => Response.json({ next: "/app/bills/7" }),
} = {}) {
  // LINE only puts the address right while it starts, so "next" is not there before.
  let next: string | null = null;
  const send = vi.fn(answer);
  const logout = vi.fn();
  const result = logInInsideLine({
    liffId: "1-a",
    liff: {
      init: async () => {
        await init();
        next = "/app/bills/7";
      },
      getIDToken: () => token,
      isInClient: () => inApp,
      logout,
    },
    next: () => next,
    secondTry,
    fetch: send as unknown as typeof fetch,
  });
  return { result, send, logout };
}

describe("opening the site inside LINE", () => {
  test("logs in without asking anything", async () => {
    const { result, send } = open();
    expect(await result).toEqual({ go: "/app/bills/7" });
    const [address, { body }] = send.mock.calls[0] as unknown as [string, { body: string }];
    expect(address).toBe("/api/auth/liff");
    expect(JSON.parse(body)).toEqual({ idToken: "token", next: "/app/bills/7" });
  });

  test("left open overnight, forgets the old token and starts again by itself", async () => {
    const { result, logout } = open({ answer: refused });
    expect(await result).toBe("start again");
    expect(logout).toHaveBeenCalledOnce();
  });

  test("starts again only once, instead of going round in circles", async () => {
    await expect(open({ answer: refused, secondTry: true }).result).rejects.toThrow();
  });

  test.each([
    ["our site is out of order", { answer: async () => new Response(null, { status: 502 }) }],
    ["there is no connection", { answer: async () => Promise.reject(new TypeError("failed")) }],
    ["LINE's script does not start", { init: async () => Promise.reject(new Error("INIT_FAILED")) }],
    ["LINE gives no token", { token: null }],
  ])("reports it when %s", async (_, trouble) => {
    await expect(open(trouble).result).rejects.toThrow();
  });
});

describe("opening the same link in an ordinary browser", () => {
  test("continues with the ordinary login", async () => {
    const { result, send } = open({ inApp: false, token: null });
    expect(await result).toEqual(WEB_LOGIN);
    expect(send).not.toHaveBeenCalled();
  });

  test("continues with the ordinary login when LINE knows them, but from yesterday", async () => {
    expect(await open({ inApp: false, answer: refused }).result).toEqual(WEB_LOGIN);
  });

  test("goes on when LINE's script does not start", async () => {
    const init = async () => Promise.reject(new Error("INIT_FAILED"));
    expect(await open({ inApp: false, init }).result).toEqual({ go: "/api/auth/line" });
  });
});
