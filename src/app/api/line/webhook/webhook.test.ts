import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { inboundEvents } from "@/db/schema";
import { STAND_IN_CHANNEL } from "../../../../../scripts/line/stand-in";
import { createTestDb } from "../../../../../tests/helpers/db";

const db = await createTestDb();
const getDb = vi.fn(() => db);
const workNow = vi.fn(async () => {});
vi.mock("@/db/client", () => ({ getDb }));
vi.mock("@/chat/run", () => ({ workNow }));
/** What the route wants to do after it has answered. */
const afterwards: (() => unknown)[] = [];
vi.mock("next/server", async (original) => ({
  ...(await original<object>()),
  after: (task: () => unknown) => afterwards.push(task),
}));
const { POST } = await import("./route");

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(async () => {
  await db.delete(inboundEvents);
  afterwards.length = 0;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const event = (id: string, change = {}) => ({
  type: "message",
  mode: "active",
  timestamp: 1_798_000_000_000,
  source: { type: "user", userId: "U1" },
  webhookEventId: id,
  deliveryContext: { isRedelivery: false },
  replyToken: `reply-${id}`,
  message: { id: `m-${id}`, type: "text", text: "กาแฟ 65" },
  ...change,
});
const post = (body: string, secret = STAND_IN_CHANNEL.channelSecret) =>
  POST(
    new Request("https://receipts.example/api/line/webhook", {
      method: "POST",
      body,
      headers: { "x-line-signature": createHmac("sha256", secret).update(body).digest("base64") },
    }),
  );
const deliver = (...events: unknown[]) => post(JSON.stringify({ destination: "Ubot", events }));
const kept = () => db.select().from(inboundEvents);

describe("the webhook of LINE", () => {
  test("keeps every event, answers, and starts the work after that", async () => {
    const response = await deliver(event("1"), event("2"));
    expect(response.status).toBe(200);
    const rows = await kept();
    expect(rows).toHaveLength(2);
    expect(workNow).not.toHaveBeenCalled();
    await afterwards[0]();
    expect(workNow).toHaveBeenCalledWith(expect.arrayContaining(rows.map(({ id }) => id)));
  });

  test("keeps an event that LINE delivers again only once", async () => {
    await deliver(event("1"));
    const again = await deliver(event("1", { deliveryContext: { isRedelivery: true } }));
    expect(again.status).toBe(200);
    expect(await kept()).toHaveLength(1);
  });

  test("answers the empty delivery with which LINE tests the address", async () => {
    expect((await deliver()).status).toBe(200);
  });

  test.each(["wrong", ""])("refuses what was signed with the secret %j", async (secret) => {
    const body = JSON.stringify({ events: [event("1")] });
    const response = secret
      ? await post(body, secret)
      : await POST(new Request("https://receipts.example/api/line/webhook", { method: "POST", body }));
    expect(response.status).toBe(401);
    expect(await kept()).toEqual([]);
    expect(afterwards).toEqual([]);
  });

  test("asks LINE to come back when the database is down", async () => {
    getDb.mockImplementationOnce(() => {
      throw Object.assign(new Error("ความลับ"), { code: "ECONNREFUSED" });
    });
    const response = await deliver(event("1"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("ความลับ");
  });

  test("is closed while the bot has no settings online", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await deliver(event("1"))).status).toBe(503);
  });

  test("refuses signed text that is no delivery", async () => {
    expect((await post("hello")).status).toBe(400);
  });
});
