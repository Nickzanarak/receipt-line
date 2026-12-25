import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createBillReader } from "@/bill/readers";
import { ctx, photo } from "../../../tests/helpers/bill-reader";

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

/** Answers with unusable text and moves the clock forward by `takesMs` each time. */
function slowNonsense(takesMs: number) {
  const timeouts: (string | null)[] = [];
  const fetch: typeof globalThis.fetch = async (_input, init) => {
    timeouts.push(new Headers(init?.headers).get("x-stainless-timeout"));
    vi.setSystemTime(Date.now() + takesMs);
    return Response.json({
      choices: [{ index: 0, finish_reason: "stop", message: { content: "?" } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  };
  const reader = createBillReader({
    model: "gpt-6-luna",
    effort: "none",
    env: { OPENAI_API_KEY: "k" },
    timeoutMs: 40_000,
    fetch,
  });
  return { reader, timeouts };
}

test("the second attempt only gets the time that is left", async () => {
  const { reader, timeouts } = slowNonsense(30_000);
  await expect(reader.read(photo, ctx)).rejects.toMatchObject({
    code: "schema",
    usage: { ms: 60_000 },
  });
  expect(timeouts).toEqual(["40", "10"]);
});

test("there is no second attempt once the time is used up", async () => {
  const { reader, timeouts } = slowNonsense(40_000);
  await expect(reader.read(photo, ctx)).rejects.toMatchObject({ code: "schema" });
  expect(timeouts).toHaveLength(1);
});
