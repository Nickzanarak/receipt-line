import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { RawBill } from "@/bill/types";
import { toIncoming } from "@/channels/line/incoming";
import { receive } from "@/chat/queue";
import { aiUsage, businesses, files, inboundEvents, transactions } from "@/db/schema";
import { sampleRaw } from "../../tests/helpers/bill-reader";
import { type Chat, makePhoto, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
});
afterAll(() => chat.stop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const table of [transactions, files, aiUsage, inboundEvents]) await chat.db.delete(table);
  chat.stored.clear();
  chat.ai.answers = [];
  chat.ai.calls = 0;
  chat.line.messaging.state.failures = [];
});

/** A receipt of 1,284 baht from today, with these fields changed. */
function bill(fields: Partial<Record<keyof RawBill["fields"], string | null>> = {}, change: Partial<RawBill> = {}): RawBill {
  const raw = sampleRaw();
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const all = { docDate: today, vendorName: "ครัวคุณต้น", ...fields };
  for (const [name, text] of Object.entries(all)) {
    raw.fields[name as keyof RawBill["fields"]] =
      text === null ? { text: null, clarity: "absent" } : { text, clarity: "clear" };
  }
  return { ...raw, ...change };
}
const photo = async (bytes?: Uint8Array) => ({ type: "image", bytes: bytes ?? (await makePhoto()) }) as const;
const entries = () => chat.db.select().from(transactions);
const usage = async () => (await chat.db.select().from(aiUsage)).map(({ outcome }) => outcome);

describe("a bill sent in the chat", () => {
  test("is saved, stored and shown on a card", async () => {
    chat.ai.answers = [bill()];
    const { words } = await chat.send(shop.sender, await photo());
    expect(words).toHaveLength(1);
    expect(words[0]).toEqual(
      expect.arrayContaining(["✅ บันทึกรายจ่ายแล้ว", "฿1,284.00", "ครัวคุณต้น", "แก้ไข", "ลบ"]),
    );
    const [entry] = await entries();
    expect(entry).toMatchObject({
      businessId: shop.businessId,
      createdBy: shop.userId,
      status: "saved",
      total: 128400,
      vendorName: "ครัวคุณต้น",
      sourceChannel: "line",
    });
    const [file] = await chat.db.select().from(files);
    expect(file).toMatchObject({ id: entry.fileId, businessId: shop.businessId, mediaType: "image/png" });
    expect([...chat.stored.keys()]).toEqual([`${shop.businessId}/${file.id}.png`]);
    expect(await usage()).toEqual(["saved"]);
  });

  test("shows only what is doubtful, and asks to look at it", async () => {
    const raw = bill({ docDate: null });
    raw.fields.total.clarity = "unclear";
    chat.ai.answers = [raw];
    const { words } = await chat.send(shop.sender, await photo());
    expect(words[0].filter((word) => word.startsWith("⚠"))).toEqual([
      "⚠ ยอดเงิน อ่านไม่ชัด",
      "⚠ ไม่พบวันที่ ใช้วันที่ส่งบิลไปก่อน",
    ]);
    expect(words[0]).toEqual(expect.arrayContaining(["✅ บันทึกรายจ่ายแล้ว", "ถูกต้อง", "แก้ไข", "ลบ"]));
    expect(await entries()).toMatchObject([{ status: "needs_review", total: 128400 }]);
  });

  test("without a readable amount asks for it", async () => {
    chat.ai.answers = [bill({ total: null })];
    const { words, buttons } = await chat.send(shop.sender, await photo());
    expect(words[0]).toEqual(expect.arrayContaining(["ยังไม่มียอดเงิน", "⚠ อ่านยอดเงินไม่ได้", "ใส่ยอด"]));
    const [entry] = await entries();
    expect(entry).toMatchObject({ status: "incomplete", total: null });
    expect(buttons[0].fillInText).toBe(`แก้ #${entry.id.slice(0, 6)} ยอด `);
    expect(await usage()).toEqual(["incomplete"]);
  });

  test("in dollars asks for the amount in baht", async () => {
    chat.ai.answers = [bill({ total: "45.00" }, { currency: "USD" })];
    const { text } = await chat.send(shop.sender, await photo());
    expect(text).toContain("เป็นเงินต่างประเทศ (45.00 USD) ช่วยบอกยอดเป็นบาท");
  });

  test("that the AI cannot read is kept, and the amount can be typed", async () => {
    chat.ai.answers = ["schema"];
    const { words } = await chat.send(shop.sender, await photo());
    expect(words[0]).toEqual(expect.arrayContaining(["ยังไม่มียอดเงิน", "ใส่ยอด"]));
    expect(await entries()).toMatchObject([{ status: "incomplete" }]);
    expect(chat.stored.size).toBe(1);
    expect(chat.ai.calls).toBe(1);
    expect(await usage()).toEqual(["ai_could_not_read"]);
  });

  test("that is a slip to the owner is money in", async () => {
    const slip = bill({ payerName: "นาย ลูกค้า ดีมาก", payeeName: "นาย สมชาย ใจดี" }, { kind: "transfer_slip" });
    chat.ai.answers = [slip];
    const { words } = await chat.send(shop.sender, await photo());
    expect(words[0]).toEqual(expect.arrayContaining(["✅ บันทึกรายรับแล้ว", "จาก", "นาย ลูกค้า ดีมาก"]));
    expect(await entries()).toMatchObject([{ direction: "income", categoryId: shop.incomeCategoryId }]);
  });

  test("that still has to be paid is kept, but not as spent", async () => {
    chat.ai.answers = [bill({}, { kind: "invoice" })];
    const { words } = await chat.send(shop.sender, await photo());
    expect(words[0]).toEqual(
      expect.arrayContaining(["✅ เก็บใบแจ้งหนี้แล้ว", "ยังไม่ได้จ่าย จึงยังไม่นับเป็นรายจ่าย", "จ่ายแล้ว"]),
    );
    expect(await entries()).toMatchObject([{ paid: false, total: 128400 }]);
  });
});

describe("a file that is no bill", () => {
  test.each([
    ["not a bill", bill({}, { isFinancial: false }), "ไม่ใช่บิลหรือสลิป", "not_financial"],
    ["several bills", bill({}, { documentCount: 2 }), "ถ่ายแยกทีละใบ", "multiple_documents"],
  ])("%s: nothing is kept", async (_, raw, words, outcome) => {
    chat.ai.answers = [raw];
    expect((await chat.send(shop.sender, await photo())).text).toContain(words);
    expect(await entries()).toEqual([]);
    expect(await chat.db.select().from(files)).toEqual([]);
    expect(chat.stored.size).toBe(0);
    expect(await usage()).toEqual([outcome]);
  });

  test.each([
    ["text", new TextEncoder().encode("hello"), "รับเฉพาะรูป"],
    ["a broken photo", new Uint8Array([0xff, 0xd8, 0xff, 0, 0]), "ไฟล์อาจเสีย"],
    ["over 10 MB", new Uint8Array(10 * 1024 * 1024 + 1), "10 MB"],
  ])("%s: the reason is told, and the AI is not asked", async (_, bytes, words) => {
    expect((await chat.send(shop.sender, { type: "file", bytes })).text).toContain(words);
    expect(chat.ai.calls).toBe(0);
    expect(chat.stored.size).toBe(0);
    expect(await chat.db.select().from(files)).toEqual([]);
  });

  test("a photo that was taken back before we got it: nothing happens", async () => {
    const event = chat.line.messaging.event(shop.sender, await photo()) as { message: { id: string } };
    chat.line.messaging.event(shop.sender, { type: "unsend", messageId: event.message.id });
    const { receive } = await import("@/chat/queue");
    const { toIncoming } = await import("@/channels/line/incoming");
    const before = chat.seenBy(shop.sender).length;
    await receive(chat.db, [toIncoming(event)!]);
    expect(await chat.run()).toMatchObject({ done: 1 });
    expect(chat.seenBy(shop.sender)).toHaveLength(before);
    expect(await entries()).toEqual([]);
  });
});

describe("when the AI is out of order", () => {
  test("the bill is kept, the person hears it once, and the card comes later", async () => {
    chat.ai.answers = ["api", "timeout", bill()];
    const { text } = await chat.send(shop.sender, await photo());
    expect(text).toContain("รับบิลไว้แล้ว จะอ่านให้อัตโนมัติ");
    expect(chat.stored.size).toBe(1);
    const before = chat.seenBy(shop.sender).length;
    await chat.later();
    expect(chat.seenBy(shop.sender)).toHaveLength(before);
    // LINE would not give the photo a second time after a while. We have it.
    chat.line.messaging.state.calls = [];
    await chat.later();
    expect(chat.line.messaging.state.calls.join()).not.toContain("/content");
    expect(chat.seenBy(shop.sender, 0).at(-1)).toContain("✅ บันทึกรายจ่ายแล้ว");
    expect(await entries()).toHaveLength(1);
  });

  test("for long, the bill becomes an entry whose amount can be typed", async () => {
    chat.ai.answers = ["api"];
    await chat.send(shop.sender, await photo());
    await chat.later();
    expect(await chat.later()).toMatchObject({ done: 1 });
    expect(chat.seenBy(shop.sender).at(-1)).toEqual(expect.arrayContaining(["ยังไม่มียอดเงิน", "ใส่ยอด"]));
    expect(await entries()).toMatchObject([{ status: "incomplete" }]);
    expect(chat.stored.size).toBe(1);
  });
});

describe("exactly one entry", () => {
  test("for each of ten photos sent together", async () => {
    chat.ai.answers = [bill()];
    const photos = await Promise.all(Array.from({ length: 10 }, (_, i) => makePhoto(i + 1)));
    const { words } = await chat.send(shop.sender, ...photos.map((bytes) => ({ type: "image", bytes }) as const));
    expect(words).toHaveLength(10);
    expect(await entries()).toHaveLength(10);
  });

  test("when our server stops after saving and before answering", async () => {
    chat.ai.answers = [bill()];
    const event = chat.line.messaging.event(shop.sender, await photo());
    const { receive } = await import("@/chat/queue");
    const { toIncoming } = await import("@/channels/line/incoming");
    await receive(chat.db, [toIncoming(event)!]);
    const before = chat.seenBy(shop.sender).length;
    await chat.run({ channel: { ...chat.channel, deliver: () => Promise.reject(new Error("stopped")) } });
    expect(await entries()).toHaveLength(1);
    await chat.later();
    expect(chat.seenBy(shop.sender).slice(before)).toMatchObject([expect.arrayContaining(["✅ บันทึกรายจ่ายแล้ว"])]);
    expect(await entries()).toHaveLength(1);
    expect(chat.ai.calls).toBe(1);
  });
});

describe("somebody who may not add", () => {
  test("because they have not signed up is invited, and nothing of theirs is taken", async () => {
    chat.line.messaging.state.calls = [];
    const { text, buttons } = await chat.send("U-stranger", await photo());
    expect(text).toContain("ยังไม่ได้สมัคร");
    expect(buttons).toMatchObject([{ label: "เริ่มใช้งาน", uri: "https://receipts.example/app" }]);
    expect(chat.line.messaging.state.calls.join()).not.toContain("/content");
    expect(chat.stored.size).toBe(0);
  });

  test("because the account is suspended is told so", async () => {
    await chat.db.update(businesses).set({ status: "suspended" });
    try {
      expect((await chat.send(shop.sender, await photo())).text).toContain("ถูกระงับ");
      expect(chat.stored.size).toBe(0);
      expect(await entries()).toEqual([]);
    } finally {
      await chat.db.update(businesses).set({ status: "active" });
    }
  });
});

test("a bill without a date gets the day on which it was sent, also when it is read later", async () => {
  chat.ai.answers = [bill({ docDate: null })];
  const yesterday = Date.now() - 24 * 3600_000;
  const event = chat.line.messaging.event(shop.sender, await photo(), { at: yesterday });
  await receive(chat.db, [toIncoming(event)!]);
  await chat.run();
  expect(await entries()).toMatchObject([
    { docDate: new Date(yesterday + 7 * 3600_000).toISOString().slice(0, 10) },
  ]);
});

test("a picture that LINE no longer has is asked for again, and leaves nothing behind", async () => {
  vi.spyOn(chat.deps.files, "put").mockRejectedValueOnce(new Error("storage is down"));
  await chat.send(shop.sender, await photo());
  const before = chat.line.messaging.state.sent.length;
  // The sign that we are working on it, then the download.
  chat.line.messaging.state.failures = [200, 404];
  await chat.later();
  expect(chat.seenBy(shop.sender, before).flat().join()).toContain("ส่งรูปนี้ใหม่");
  expect(await chat.db.select().from(files)).toEqual([]);
  expect(await entries()).toEqual([]);
});

describe("near the end of what may be read", () => {
  const use = (count: number, costUsd = 0) =>
    chat.db.insert(aiUsage).values(
      Array.from({ length: count }, () => ({
        businessId: shop.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd, ms: 1, outcome: "saved",
      })),
    );
  beforeEach(() => {
    chat.ai.answers = [bill()];
  });

  test("the card is followed by how many bills are left", async () => {
    await use(79);
    const { words } = await chat.send(shop.sender, await photo());
    expect(words).toHaveLength(2);
    expect(words[1].join()).toMatch(/80 จาก 100 ใบ เหลือ 20 ใบ/);
    expect((await chat.send(shop.sender, await photo())).words).toHaveLength(1);
  });

  test("the last one says that it was the last", async () => {
    await use(99);
    const { words } = await chat.send(shop.sender, await photo());
    expect(words[1].join()).toMatch(/ครบ 100 ใบ[\s\S]*วันที่ 1 [\s\S]*พิมพ์/);
  });

  test("once the budget of the day is used no AI is asked, and typing still works", async () => {
    await use(1, 1);
    const { text } = await chat.send(shop.sender, await photo());
    expect(text).toMatch(/ยังไม่ได้บันทึก[\s\S]*พรุ่งนี้[\s\S]*พิมพ์/);
    expect(await entries()).toEqual([]);
    expect((await chat.send(shop.sender, { type: "text", text: "กาแฟ 65" })).text).toContain("฿65.00");
    expect((await chat.send(shop.sender, { type: "text", text: "เมื่อเช้าไปซื้อของที่ตลาดหมด 320 นะ" })).text).toBeTruthy();
    expect([chat.ai.calls, chat.ai.noteCalls]).toEqual([0, 0]);
  });
});
