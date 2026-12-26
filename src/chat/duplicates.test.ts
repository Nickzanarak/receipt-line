import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { RawBill } from "@/bill/types";
import { aiUsage, auditLog, businesses, files, inboundEvents, transactions } from "@/db/schema";
import { sampleRaw } from "../../tests/helpers/bill-reader";
import { type Chat, makePhoto, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
let other: typeof shop;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
  other = await chat.customer("ร้านคนอื่น");
});
afterAll(() => chat.stop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [auditLog, transactions, files, aiUsage, inboundEvents]) await chat.db.delete(table);
  chat.stored.clear();
  Object.assign(chat.ai, { answers: [slip("REF-1")], calls: 0 });
});

function slip(slipRef: string | null): RawBill {
  const raw = sampleRaw();
  raw.kind = "transfer_slip";
  raw.fields.slipRef = slipRef ? { text: slipRef, clarity: "clear" } : { text: null, clarity: "absent" };
  return raw;
}
const image = (bytes: Uint8Array) => ({ type: "image", bytes }) as const;
const active = async () => (await chat.db.select().from(transactions)).filter(({ deletedAt }) => !deletedAt);
const outcomes = async () => (await chat.db.select().from(aiUsage)).map(({ outcome }) => outcome);
const DUPLICATE = "🔁 บันทึกบิลนี้ไว้แล้ว จึงไม่ได้บันทึกซ้ำ";

describe("a bill that was sent before", () => {
  test("as the same file is shown, without asking the AI again", async () => {
    const bytes = await makePhoto(1);
    await chat.send(shop.sender, image(bytes));
    const { words } = await chat.send(shop.sender, image(bytes));
    expect(words).toEqual([expect.arrayContaining([DUPLICATE, "฿1,284.00", "บันทึกเพิ่ม"])]);
    expect(await active()).toHaveLength(1);
    expect(chat.ai.calls).toBe(1);
  });

  test("as another photo of the same slip is shown too", async () => {
    await chat.send(shop.sender, image(await makePhoto(1)));
    const { words } = await chat.send(shop.sender, image(await makePhoto(2)));
    expect(words[0]).toContain(DUPLICATE);
    expect(await active()).toHaveLength(1);
    expect(await outcomes()).toEqual(["saved", "duplicate"]);
  });

  test("is saved again when the person wants that, once", async () => {
    const bytes = await makePhoto(1);
    await chat.send(shop.sender, image(bytes));
    const { buttons } = await chat.send(shop.sender, image(bytes));
    const { data } = buttons.find(({ label }) => label === "บันทึกเพิ่ม")!;
    for (let i = 0; i < 2; i++) {
      const { words } = await chat.send(shop.sender, { type: "button", data: data! });
      expect(words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
      expect(await active()).toMatchObject([{ total: 128400 }, { total: 128400 }]);
    }
  });

  test("cannot be saved again while the account is suspended", async () => {
    const bytes = await makePhoto(1);
    await chat.send(shop.sender, image(bytes));
    const { buttons } = await chat.send(shop.sender, image(bytes));
    await chat.db.update(businesses).set({ status: "suspended" });
    try {
      const data = buttons.find(({ label }) => label === "บันทึกเพิ่ม")!.data!;
      expect((await chat.send(shop.sender, { type: "button", data })).text).toContain("ถูกระงับ");
      expect(await active()).toHaveLength(1);
    } finally {
      await chat.db.update(businesses).set({ status: "active" });
    }
  });

  test("sent twice at the same moment gives one entry and one question", async () => {
    const bytes = await makePhoto(1);
    const { words } = await chat.send(shop.sender, image(bytes), image(bytes));
    expect(words.filter((card) => card.includes(DUPLICATE))).toHaveLength(1);
    expect(words).toHaveLength(2);
    expect(await active()).toHaveLength(1);
  });

  test("answers the same when the first answer did not arrive", async () => {
    const bytes = await makePhoto(1);
    await chat.send(shop.sender, image(bytes));
    chat.line.messaging.state.failures = [];
    const { receive } = await import("@/chat/queue");
    const { toIncoming } = await import("@/channels/line/incoming");
    await receive(chat.db, [toIncoming(chat.line.messaging.event(shop.sender, image(bytes)))!]);
    await chat.run({ channel: { ...chat.channel, deliver: () => Promise.reject(new Error("stopped")) } });
    await chat.later();
    expect(chat.seenBy(shop.sender).at(-1)).toContain(DUPLICATE);
  });

  test("and deleted since is saved like a new one", async () => {
    const bytes = await makePhoto(1);
    const { ids } = await chat.send(shop.sender, image(bytes));
    await chat.send(shop.sender, { type: "text", text: "ลบ", replyTo: ids[0] });
    expect((await chat.send(shop.sender, image(bytes))).words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
  });

  test("but could not be read then is read again", async () => {
    chat.ai.answers = ["schema", slip("REF-1")];
    const bytes = await makePhoto(1);
    await chat.send(shop.sender, image(bytes));
    expect((await chat.send(shop.sender, image(bytes))).words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
  });

  test("by somebody else is none of our business", async () => {
    const bytes = await makePhoto(1);
    await chat.send(other.sender, image(bytes));
    expect((await chat.send(shop.sender, image(bytes))).words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
  });

  test("without a reference is only recognised by its file", async () => {
    chat.ai.answers = [slip(null)];
    await chat.send(shop.sender, image(await makePhoto(1)));
    expect((await chat.send(shop.sender, image(await makePhoto(2)))).words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
  });
});

describe("a limit that is reached", () => {
  const use = (outcome: string, count: number) =>
    chat.db.insert(aiUsage).values(
      Array.from({ length: count }, () => ({
        businessId: shop.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1, outcome,
      })),
    );

  test.each([
    ["saved", 100, "ครบ 100 ใบ"],
    ["not_financial", 20, "20 รูป"],
  ])("by %s: nothing is taken or read, and typing still works", async (outcome, count, words) => {
    await use(outcome, count - 1);
    expect((await chat.send(shop.sender, image(await makePhoto(1)))).words[0]).toContain("✅ บันทึกรายจ่ายแล้ว");
    await use(outcome, 1);
    chat.line.messaging.state.calls = [];
    const { text } = await chat.send(shop.sender, image(await makePhoto(2)));
    expect(text).toContain(words);
    expect(text).toContain("กาแฟ 65");
    expect(chat.line.messaging.state.calls.join()).not.toContain("/content");
    expect(chat.ai.calls).toBe(1);
    expect((await chat.send(shop.sender, { type: "text", text: "กาแฟ 65" })).text).toContain("฿65.00");
  });

  test("does not touch a bill that we have taken already", async () => {
    chat.ai.answers = ["api", slip("REF-1")];
    await chat.send(shop.sender, image(await makePhoto(1)));
    await use("saved", 100);
    await chat.later();
    expect(chat.seenBy(shop.sender).at(-1)).toContain("✅ บันทึกรายจ่ายแล้ว");
  });
});
