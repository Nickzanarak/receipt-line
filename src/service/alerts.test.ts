import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { ChatChannel } from "@/chat/work";
import { aiUsage, serviceAlerts, serviceOwners, serviceSettings } from "@/db/schema";
import { alertOwner } from "@/service/alerts";
import { type Chat, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
  await chat.db.insert(serviceOwners).values({ channel: "line", externalId: "U-owner" });
});
afterAll(() => chat.stop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [aiUsage, serviceAlerts]) await chat.db.delete(table);
  await setBudget(1);
});

/** LINE remembers what was sent under a key, and the budget is part of it: each test has its own. */
const setBudget = (aiBudgetUsd: number) => chat.db.update(serviceSettings).set({ aiBudgetUsd });
const spend = (costUsd: number) =>
  chat.db.insert(aiUsage).values({
    businessId: shop.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd, ms: 1, outcome: "saved",
  });
/** What the owner is told now. */
async function told(channel: ChatChannel = chat.channel) {
  const before = chat.line.messaging.state.sent.length;
  await alertOwner({ db: chat.db, channel });
  return chat.seenBy("U-owner", before).flat().join("\n");
}

test("the owner hears of 80% and of the end of the budget, each once", async () => {
  await spend(0.79);
  expect(await told()).toBe("");
  await spend(0.01);
  expect(await told()).toMatch(/80%[\s\S]*0\.80[\s\S]*1\.00/);
  expect(await told()).toBe("");
  await spend(0.3);
  expect(await told()).toMatch(/หยุดอ่าน/);
  await spend(0.3);
  // LINE would drop a repeated message, too. We do not even try.
  const deliver = vi.fn<ChatChannel["deliver"]>();
  await told({ ...chat.channel, deliver });
  expect(deliver).not.toHaveBeenCalled();
});

test("one bill can jump over 80%, and then only the end is told", async () => {
  await setBudget(2);
  await spend(5);
  expect(await told()).toMatch(/หยุดอ่าน/);
  expect(await told()).toBe("");
});

test("a larger budget is watched anew", async () => {
  await setBudget(3);
  await spend(3);
  expect(await told()).toMatch(/หยุดอ่าน/);
  await setBudget(3.75);
  expect(await told()).toMatch(/80%/);
});

test("what LINE does not take is sent the next time, under the same key", async () => {
  await setBudget(4);
  await spend(3.5);
  const keys: string[] = [];
  const deliver = vi.fn<ChatChannel["deliver"]>(async (_to, _answers, key) => {
    keys.push(key);
    throw new Error("LINE is down");
  });
  expect(await told({ ...chat.channel, deliver })).toBe("");
  deliver.mockImplementationOnce(async (_to, _answers, key) => {
    keys.push(key);
    return "quota_used_up";
  });
  expect(await told({ ...chat.channel, deliver })).toBe("");
  expect(new Set(keys).size).toBe(1);
  expect(await told()).toMatch(/80%/);
});
