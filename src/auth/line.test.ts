import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { lineLogin, LineRefused, verifyLineToken } from "@/auth/line";
import { idToken, PEOPLE, startLine } from "../../scripts/line/stand-in";

const [somchai] = PEOPLE;
let line: Awaited<ReturnType<typeof startLine>>;
const login = () => lineLogin({ NODE_ENV: "test", LINE_STAND_IN_URL: line.url });

beforeAll(async () => {
  line = await startLine(0);
});
afterAll(() => line.stop());

describe("a token from LINE", () => {
  test("tells who somebody is", async () => {
    expect(await verifyLineToken(login(), await idToken(somchai))).toEqual({
      channel: "line",
      externalId: somchai.id,
      name: "สมชาย ใจดี",
    });
    const withNonce = await idToken(somchai, { nonce: "n1" });
    expect(await verifyLineToken(login(), withNonce, "n1")).toMatchObject({ externalId: somchai.id });
  });

  test.each<[string, () => Promise<string> | string, string?]>([
    ["only a LINE user ID", () => somchai.id],
    ["nothing", () => ""],
    ["a token for another service", () => idToken(somchai, { channelId: "another" })],
    ["an expired token", () => idToken(somchai, { expiresIn: -60 })],
    ["a token of another login", () => idToken(somchai, { nonce: "n1" }), "n2"],
    ["a token without the number of this login", () => idToken(somchai), "n2"],
  ])("is refused when it is %s", async (_, token, nonce) => {
    await expect(verifyLineToken(login(), await token(), nonce)).rejects.toThrow(LineRefused);
  });

  // LINE does not document how it reports errors, so its answer is checked again.
  test.each<[string, Record<string, unknown>]>([
    ["an error with status 200", { error: "invalid_request" }],
    ["another service", { aud: "another" }],
    ["another sender", { iss: "https://evil.example" }],
    ["the past", { exp: 1 }],
    ["another login", { nonce: "n2" }],
    ["nobody", { sub: "" }],
  ])("is refused when LINE's answer is about %s", async (_, change) => {
    const good = {
      iss: "https://access.line.me",
      sub: somchai.id,
      aud: login().channelId,
      exp: Math.floor(Date.now() / 1000) + 60,
      nonce: "n1",
      name: "x",
    };
    const answer = (value: object) => vi.fn(async () => Response.json(value)) as unknown as typeof fetch;
    expect(await verifyLineToken(login(), "t", "n1", answer(good))).toMatchObject({ name: "x" });
    const bad = "error" in change ? change : { ...good, ...change };
    await expect(verifyLineToken(login(), "t", "n1", answer(bad))).rejects.toThrow(LineRefused);
  });

  test("is not called refused when LINE is out of order", async () => {
    const down = (async () => new Response("busy", { status: 503 })) as typeof fetch;
    const error = await verifyLineToken(login(), "t", undefined, down).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LineRefused);
  });
});

describe("which LINE we talk to", () => {
  const channel = { LINE_LOGIN_CHANNEL_ID: "1", LINE_LOGIN_CHANNEL_SECRET: "s" };

  test("is the real one as soon as there is a channel", () => {
    expect(lineLogin({ ...channel, NODE_ENV: "development" }).apiUrl).toBe("https://api.line.me");
  });

  test("is never guessed when half of the channel is missing", () => {
    const env = { NODE_ENV: "development", LINE_LOGIN_CHANNEL_ID: "1" };
    expect(() => lineLogin(env)).toThrow("LINE_LOGIN_CHANNEL_SECRET");
  });

  test("is never the stand-in on a server", () => {
    const env = { NODE_ENV: "production", LINE_STAND_IN_URL: "http://127.0.0.1:1" } as const;
    expect(() => lineLogin(env)).toThrow("LINE_LOGIN_CHANNEL_ID");
    expect(lineLogin({ ...env, ...channel })).toMatchObject({
      authorizeUrl: "https://access.line.me",
      apiUrl: "https://api.line.me",
    });
  });
});
