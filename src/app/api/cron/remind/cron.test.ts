import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const remindNow = vi.fn(async () => ({ made: 1, told: 2, failed: 0 }));
vi.mock("@/chat/run", () => ({ remindNow }));
const { GET } = await import("./route");

const call = (authorization?: string) =>
  GET(new Request("https://receipts.example/api/cron/remind", { headers: authorization ? { authorization } : {} }));
beforeEach(() => vi.stubEnv("CRON_SECRET", "0123456789abcdef"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test("the timer reminds people", async () => {
  expect(await (await call("Bearer 0123456789abcdef")).json()).toEqual({ made: 1, told: 2, failed: 0 });
});

test.each([undefined, "Bearer wrong"])("%j is not the timer", async (authorization) => {
  expect((await call(authorization)).status).toBe(401);
  expect(remindNow).not.toHaveBeenCalled();
});

test.each(["vercel.json", "vercel.live.json"])("%s calls it once a day, in the morning in Thailand", (file) => {
  const { crons } = JSON.parse(readFileSync(file, "utf8"));
  expect(crons).toContainEqual({ path: "/api/cron/remind", schedule: "0 1 * * *" });
});
