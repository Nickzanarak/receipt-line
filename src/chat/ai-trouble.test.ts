import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { aiUsage, businesses, files, inboundEvents, serviceAlerts, serviceOwners, serviceSettings, transactions } from "@/db/schema";
import { withScope } from "@/db/scope";
import { noteUsage } from "@/entries/ai-usage";
import { housekeeping } from "@/entries/purge";
import { todayInBangkok } from "@/lib/thai-date";
import { alertOwner } from "@/service/alerts";
import { aiCosts, budgetOf } from "@/service/owner";
import { sampleRaw } from "../../tests/helpers/bill-reader";
import { type Chat, makePhoto, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
let owner: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
  owner = await chat.customer("เจ้าของ");
  await chat.db.insert(serviceOwners).values({ channel: "line", externalId: owner.sender });
});
afterAll(() => chat.stop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [transactions, files, aiUsage, inboundEvents, serviceAlerts]) await chat.db.delete(table);
  await setStatus("active");
  await setBudget(1);
  chat.stored.clear();
  chat.ai.answers = [good()];
  chat.ai.calls = 0;
});

const setStatus = (status: "active" | "suspended") => chat.db.update(businesses).set({ status }).where(eq(businesses.id, shop.businessId));
const setBudget = (aiBudgetUsd: number) => chat.db.update(serviceSettings).set({ aiBudgetUsd });
const sendBill = async () => chat.send(shop.sender, { type: "image", bytes: await makePhoto() });
const say = async (text: string) => (await chat.send(shop.sender, { type: "text", text })).text;
const asOwner = <T,>(run: Parameters<typeof withScope<T>>[2]) => withScope(chat.db, { userId: owner.userId }, run);
const spent = async () => (await asOwner(budgetOf))!.spent;
function good() {
  const raw = sampleRaw();
  raw.fields.docDate = { text: todayInBangkok(), clarity: "clear" };
  return raw;
}
async function told() {
  const before = chat.line.messaging.state.sent.length;
  await alertOwner({ db: chat.db, channel: chat.channel });
  return chat.seenBy(owner.sender, before).flat().join("\n");
}

describe("when the AI answers nobody", () => {
  beforeEach(() => {
    chat.ai.answers = ["api"];
  });

  test("the owner of the service hears of it once a day, and sees how often", async () => {
    await sendBill();
    await sendBill();
    expect(await told()).toBe("");
    await sendBill();
    expect(await told()).toContain("AI อ่านบิลไม่ได้");
    await sendBill();
    expect(await told()).toBe("");
    expect(await asOwner(aiCosts)).toMatchObject([{ outcome: "ai_unavailable", calls: 4 }]);
  });

  test("a call that never got there is noted too, at no cost", async () => {
    await withScope(chat.db, { userId: shop.userId }, async (tx) => {
      await noteUsage(tx, shop.businessId, null, "ai_unavailable");
      await noteUsage(tx, shop.businessId, null, "note_unclear");
    });
    expect(await asOwner(aiCosts)).toMatchObject([{ outcome: "ai_unavailable", calls: 1, costUsd: 0 }]);
  });

  test("a bill that was read in between ends it", async () => {
    await sendBill();
    await sendBill();
    chat.ai.answers = [good()];
    await sendBill();
    chat.ai.answers = ["api"];
    await sendBill();
    expect(await told()).toBe("");
  });
});

describe("a budget of nothing", () => {
  test("also stops the AI for bills that wait, which are kept without an amount", async () => {
    chat.ai.answers = ["api"];
    await sendBill();
    await setBudget(0);
    chat.ai.calls = 0;
    await chat.later();
    await chat.later();
    expect(chat.ai.calls).toBe(0);
    expect(await chat.db.select().from(transactions)).toMatchObject([{ status: "incomplete" }]);
  });
});

describe("what the AI cost is noted, also when", () => {
  test("the account is suspended while it reads", async () => {
    const { readBill } = chat.deps;
    chat.deps.readBill = async (...given) => {
      const result = await readBill(...given);
      await setStatus("suspended");
      return result;
    };
    try {
      await sendBill();
    } finally {
      chat.deps.readBill = readBill;
    }
    expect(await chat.db.$count(transactions)).toBe(0);
    expect(await spent()).toBeGreaterThan(0);
  });

  test("the database refuses the bill", async () => {
    // No answer of a real AI holds this character any more, see attempts.test.ts.
    chat.ai.answers = [{ ...good(), description: "ค่า\u0000น้ำ" }];
    await sendBill();
    expect(await chat.db.$count(transactions)).toBe(0);
    expect(await spent()).toBeGreaterThan(0);
  });
});

test("a picture that waited while the account was suspended becomes an entry later", async () => {
  chat.ai.answers = ["api"];
  await sendBill();
  await setStatus("suspended");
  await chat.later();
  await setStatus("active");
  const tidy = () => housekeeping({ db: chat.db, files: chat.deps.files });
  // The queue could still be at work on it.
  expect(await tidy()).toMatchObject({ adopted: 0 });
  await chat.db.update(files).set({ createdAt: new Date(Date.now() - 25 * 3600_000) });
  expect(await tidy()).toMatchObject({ adopted: 1 });
  expect(await chat.db.select().from(transactions)).toMatchObject([{ status: "incomplete" }]);
  expect(chat.stored.size).toBe(1);
});

describe("asking how many bills are left", () => {
  test("says when no bill is read today", async () => {
    await setBudget(0);
    expect(await say("โควตา")).toContain("หยุดอ่านบิลชั่วคราว");
  });

  test("and small talk say that the account is suspended, and whom to ask", async () => {
    await setStatus("suspended");
    expect(await say("โควตา")).toContain("ถูกระงับ");
    const answer = await say("สวัสดี");
    expect(answer).toContain("ถูกระงับ");
    expect(answer).toContain("ติดต่อเรา");
    expect(answer).not.toContain("ส่งรูปบิลหรือสลิปมาได้เลย");
  });
});

test.each(["เดือนที่แล้ว", "เดือนก่อน", "เดือนนี้"])("%s can also be typed", async (words) => {
  expect(await say(words)).toContain("เงินเข้า ฿");
});
