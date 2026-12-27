import { afterEach, beforeEach, expect, test, vi } from "vitest";

const workNow = vi.fn(async () => ({ done: 2, later: 0, failed: 0 }));
const forgetOld = vi.fn(async () => {});
const housekeeping = vi.fn(async () => ({ purged: 3, adopted: 0, closed: 0, problems: 0 }));
vi.mock("@/entries/purge", () => ({ housekeeping }));
vi.mock("@/storage/bill-files", () => ({ billFiles: () => ({}) }));
vi.mock("@/chat/run", () => ({ workNow }));
vi.mock("@/chat/queue", () => ({ forgetOld }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
const { GET } = await import("./route");

const SECRET = "0123456789abcdef";
const call = (authorization?: string) =>
  GET(new Request("https://receipts.example/api/cron/work", { headers: authorization ? { authorization } : {} }));
beforeEach(() => vi.stubEnv("CRON_SECRET", SECRET));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

test("the timer works through what is waiting and forgets what is old", async () => {
  const response = await call(`Bearer ${SECRET}`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ done: 2, later: 0, failed: 0, purged: 3, adopted: 0, closed: 0, problems: 0 });
  expect(workNow).toHaveBeenCalledOnce();
  expect(forgetOld).toHaveBeenCalledOnce();
});

test.each([undefined, "", SECRET, "Bearer ", "Bearer wrong", `bearer ${SECRET}x`])(
  "%j is not the timer",
  async (authorization) => {
    expect((await call(authorization)).status).toBe(401);
    expect(workNow).not.toHaveBeenCalled();
    expect(housekeeping).not.toHaveBeenCalled();
  },
);

test("without a secret in the settings nobody is the timer", async () => {
  vi.stubEnv("CRON_SECRET", "");
  expect((await call("Bearer ")).status).toBe(401);
  expect((await call("Bearer undefined")).status).toBe(401);
});
