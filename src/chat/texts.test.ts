import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { NoteAnswer } from "@/bill/note-reader";
import { toIncoming } from "@/channels/line/incoming";
import { receive } from "@/chat/queue";
import { aiUsage, auditLog, businesses, categories, files, inboundEvents, transactions } from "@/db/schema";
import { sampleRaw } from "../../tests/helpers/bill-reader";
import { addTransaction } from "../../tests/helpers/db";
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
  Object.assign(chat.ai, { answers: [], calls: 0, notes: [], noteCalls: 0 });
});

const entries = () => chat.db.select().from(transactions).orderBy(transactions.sourceItem);
const history = () => chat.db.select().from(auditLog).orderBy(auditLog.createdAt);
const type = (text: string, replyTo?: string) => chat.send(shop.sender, { type: "text", text, replyTo });
const tap = (data: string, sender = shop.sender) => chat.send(sender, { type: "button", data });
const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const aiItem = (change: Partial<NoteAnswer["items"][number]> = {}): NoteAnswer["items"][number] => ({
  description: "กาแฟ",
  amount: "65",
  direction: "expense",
  category: "อื่นๆ",
  date: null,
  ...change,
});

describe("typing what was spent", () => {
  test("makes an entry of today", async () => {
    const { words } = await type("กาแฟ 65");
    expect(words).toEqual([expect.arrayContaining(["✅ บันทึกรายจ่ายแล้ว", "฿65.00", "กาแฟ"])]);
    expect(await entries()).toMatchObject([
      { total: 6500, docDate: today, kind: null, status: "saved", createdBy: shop.userId, businessId: shop.businessId },
    ]);
  });

  test("makes one entry and one card of each part", async () => {
    const { words } = await type("กาแฟ 65 + แท็กซี่ 200\nขาย เค้ก 90");
    expect(words).toHaveLength(3);
    expect(await entries()).toMatchObject([
      { total: 6500, sourceItem: 0 },
      { total: 20000, sourceItem: 1 },
      { total: 9000, sourceItem: 2, direction: "income", categoryId: shop.incomeCategoryId },
    ]);
  });

  test("uses the category that the person chose for the same thing before", async () => {
    const [travel] = await chat.db
      .insert(categories)
      .values({ businessId: shop.businessId, direction: "expense", name: "เดินทาง", position: 1 })
      .returning();
    await addTransaction(chat.db, shop, { description: "แท็กซี่", categoryId: travel.id });
    const { words } = await type("แท็กซี่ 80");
    expect(words[0]).toContain("เดินทาง");
    expect(chat.ai.noteCalls).toBe(0);
  });

  test("asks the AI for the category of something new", async () => {
    chat.ai.notes = [{ items: [aiItem({ category: "เดินทาง", amount: "999", direction: "income" })] }];
    const { words } = await type("ค่าเรือ 40");
    expect(words[0]).toEqual(expect.arrayContaining(["เดินทาง", "฿40.00", "✅ บันทึกรายจ่ายแล้ว"]));
    const usage = await chat.db.select().from(aiUsage);
    expect(usage).toMatchObject([{ outcome: "note", businessId: shop.businessId }]);
  });

  test("works without the AI", async () => {
    chat.ai.notes = ["api"];
    expect((await type("ค่าเรือ 40")).words[0]).toEqual(expect.arrayContaining(["อื่นๆ", "฿40.00"]));
  });

  test("lets the AI read what the rules do not understand", async () => {
    chat.ai.notes = [{ items: [aiItem({ direction: "income", amount: "120" })] }];
    const { words } = await type("ขายกาแฟ 120");
    expect(words[0]).toEqual(expect.arrayContaining(["✅ บันทึกรายรับแล้ว", "฿120.00"]));
  });

  test.each([[["api"]], [[{ items: [] }]], [[{ items: [aiItem({ amount: "5000" })] }]]])(
    "asks instead of guessing when nobody understands it (%j)",
    async (notes) => {
      chat.ai.notes = notes as typeof chat.ai.notes;
      expect((await type("กาแฟ 65 ร้านอเมซอน")).text).toContain("เช่น กาแฟ 65");
      expect(await entries()).toEqual([]);
    },
  );

  test.each([
    ["65", "ค่าอะไร"],
    ["กาแฟ", "ยอดเท่าไร"],
    ["ก 1+ข 2+ค 3+ง 4+จ 5+ฉ 6", "ครั้งละไม่เกิน 5 รายการ"],
    ["สวัสดี", "ส่งรูปบิล"],
    ["แก้", "ตอบกลับการ์ด"],
    ["ลบ", "ตอบกลับการ์ด"],
    ["แก้ ยอด 100", "ตอบกลับการ์ด"],
    ["ยอด 100", "ตอบกลับการ์ด"],
    ["จ่ายแล้ว", "ตอบกลับการ์ด"],
    ["หมวด เดินทาง", "ตอบกลับการ์ด"],
  ])("%j is answered with a hint, and nothing is saved", async (text, hint) => {
    expect((await type(text)).text).toContain(hint);
    expect(await entries()).toEqual([]);
    expect(chat.ai.noteCalls).toBe(0);
  });

  test.each(["แก้วน้ำ 50", "ร้าน แม็คโคร 50", "ลบรอยสิว 50"])("%s is no correction", async (text) => {
    expect((await type(text)).text).toContain("฿50.00");
  });

  test("a message that is worked on twice makes one entry", async () => {
    const event = chat.line.messaging.event(shop.sender, { type: "text", text: "กาแฟ 65 + ชา 40" });
    await receive(chat.db, [toIncoming(event)!]);
    await chat.run({ channel: { ...chat.channel, deliver: () => Promise.reject(new Error("stopped")) } });
    await chat.later();
    expect(await entries()).toHaveLength(2);
    expect(chat.seenBy(shop.sender).at(-1)).toContain("ชา");
  });

  test("that is not paid yet does not count as spent", async () => {
    const { words } = await type("ยังไม่จ่าย ค่าของ 500");
    expect(words[0]).toEqual(expect.arrayContaining(["ค่าของ", "จ่ายแล้ว"]));
    chat.ai.notes = [{ items: [aiItem({ description: "ค่าของ", amount: "700" })] }];
    await type("ค่าของร้านเจ๊ วันที่ 24 700 ค้างจ่าย");
    const saved = (await entries()).map(({ paid, total }) => [total, paid]);
    expect(saved).toEqual(expect.arrayContaining([[50000, false], [70000, false]]));
  });

  test("asks for the whole amount in digits instead of calculating, without the AI", async () => {
    expect((await type("ค่าเช่า 5 พัน")).text).toContain("ตัวเลข");
    expect((await type("ข้าวกล่อง 50 x 3")).text).toContain("ยอดรวม");
    expect(chat.ai.noteCalls).toBe(0);
    expect(await entries()).toEqual([]);
  });

  test("belongs to the day on which it was sent, also when we get to it later", async () => {
    const day = 24 * 3600_000;
    const past = (text: string) =>
      toIncoming(chat.line.messaging.event(shop.sender, { type: "text", text }, { at: Date.now() - day }))!;
    await receive(chat.db, [past("กาแฟ 65")]);
    await chat.run();
    await receive(chat.db, [past("เมื่อวาน ชา 40")]);
    await chat.run();
    const ago = (days: number) => new Date(Date.now() + 7 * 3600_000 - days * day).toISOString().slice(0, 10);
    const days = Object.fromEntries((await entries()).map(({ description, docDate }) => [description, docDate]));
    expect(days).toEqual({ กาแฟ: ago(1), ชา: ago(2) });
  });

  test("is limited to 60 messages an hour", async () => {
    for (let i = 0; i < 60; i++) await addTransaction(chat.db, shop, { createdBy: shop.userId });
    expect((await type("กาแฟ 65")).text).toContain("60 ข้อความ");
    expect(await entries()).toHaveLength(60);
    // Somebody else is not held up by that.
    expect((await chat.send(other.sender, { type: "text", text: "กาแฟ 65" })).text).toContain("฿65.00");
  });

  test("is refused while the account is suspended", async () => {
    await chat.db.update(businesses).set({ status: "suspended" });
    try {
      expect((await type("กาแฟ 65")).text).toContain("ถูกระงับ");
      expect(await entries()).toEqual([]);
    } finally {
      await chat.db.update(businesses).set({ status: "active" });
    }
  });
});

describe("answering a card", () => {
  test("corrects its entry, shows it again, and keeps what it was", async () => {
    const { ids } = await type("กาแฟ 65");
    const { words, ids: next } = await type("ยอด 70\nร้าน เจ๊หมวย", ids[0]);
    expect(words[0]).toEqual(expect.arrayContaining(["✏️ แก้ไขแล้ว", "฿70.00", "เจ๊หมวย"]));
    const [entry] = await entries();
    expect(entry).toMatchObject({ total: 7000, vendorName: "เจ๊หมวย" });
    expect(await history()).toMatchObject([
      {
        action: "edit",
        userId: shop.userId,
        transactionId: entry.id,
        changes: { total: { from: 6500, to: 7000 }, vendorName: { from: null, to: "เจ๊หมวย" } },
      },
    ]);
    // The new card can be answered as well, and the old one still can.
    await type("ยอด 75", next[0]);
    await type("80", ids[0]);
    expect(await entries()).toMatchObject([{ total: 8000 }]);
  });

  test("works with the name of the entry too, as the edit button writes it", async () => {
    const { buttons } = await type("กาแฟ 65");
    const { fillInText } = buttons.find(({ label }) => label === "แก้ไข")!;
    expect((await type(`${fillInText}ยอด 70`)).text).toContain("฿70.00");
    expect((await type("แก้ #ffffff ยอด 70")).text).toContain("ไม่พบ");
  });

  test("moves it to a category that exists, or names those that do", async () => {
    const { ids } = await type("กาแฟ 65");
    const missing = await type("หมวด ไม่มีจริง", ids[0]);
    expect(missing.text).toContain("เดินทาง");
    expect(await history()).toEqual([]);
    expect((await type("หมวด เดินทาง", ids[0])).words[0]).toContain("เดินทาง");
    expect(await history()).toMatchObject([{ changes: { category: { from: "อื่นๆ", to: "เดินทาง" } } }]);
  });

  test("finds a category by a part of its name, when only one has it", async () => {
    const { ids } = await type("กาแฟ 65");
    expect((await type("หมวด ทาง", ids[0])).words[0]).toContain("เดินทาง");
    expect((await type("หมวด ท", ids[0])).text).toContain("ไม่มีหมวดนี้");
  });

  test("changes money out into money in", async () => {
    const { ids } = await type("กาแฟ 65");
    expect((await type("รายรับ", ids[0])).words[0]).toContain("อื่นๆ");
    expect(await entries()).toMatchObject([{ direction: "income", categoryId: shop.incomeCategoryId }]);
  });

  test("that is not understood explains how, and changes nothing", async () => {
    const { ids } = await type("กาแฟ 65");
    expect((await type("ผิดนะ", ids[0])).text).toContain("ยอด 1,248");
    expect(await history()).toEqual([]);
  });

  test("with ลบ moves it to the trash, and it can come back", async () => {
    const { ids } = await type("กาแฟ 65");
    const { words, buttons } = await type("ลบ", ids[0]);
    expect(words[0]).toEqual(expect.arrayContaining(["🗑 ลบแล้ว กู้คืนได้ใน 30 วัน", "เลิกทำ"]));
    expect((await entries())[0].deletedAt).not.toBeNull();
    const back = await tap(buttons[0].data!);
    expect(back.words[0]).toContain("↩️ กู้คืนแล้ว");
    expect((await entries())[0].deletedAt).toBeNull();
    expect((await history()).map(({ action }) => action)).toEqual(["delete", "restore"]);
  });

  test("of a deleted entry changes nothing", async () => {
    const { ids } = await type("กาแฟ 65");
    await type("ลบ", ids[0]);
    expect((await type("ยอด 70", ids[0])).words[0]).toEqual(expect.arrayContaining(["เลิกทำ"]));
    expect(await entries()).toMatchObject([{ total: 6500 }]);
  });

  test("of somebody else changes nothing", async () => {
    const { ids } = await type("กาแฟ 65");
    const [{ id }] = await entries();
    const stranger = (text: string, replyTo?: string) => chat.send(other.sender, { type: "text", text, replyTo });
    expect((await stranger("ยอด 1", ids[0])).text).toContain("ไม่พบ");
    expect((await stranger(`แก้ #${id.slice(0, 6)} ยอด 1`)).text).toContain("ไม่พบ");
    for (const action of ["confirm", "delete", "paid", "restore", "edit"]) {
      expect((await tap(`${action}:${id}`, other.sender)).text).toContain("ไม่พบ");
    }
    expect(await entries()).toMatchObject([{ total: 6500, deletedAt: null }]);
    expect(await history()).toEqual([]);
  });

  test("an answer to another message of ours can still be a new entry", async () => {
    const { ids } = await type("สวัสดี");
    expect((await type("กาแฟ 65", ids[0])).text).toContain("฿65.00");
  });

  test("an answer to one's own photo is about that bill", async () => {
    chat.ai.answers = [sampleRaw()];
    const { events } = await chat.send(shop.sender, { type: "image", bytes: await makePhoto() });
    const { id } = (events[0] as unknown as { message: { id: string } }).message;
    expect((await type("ยอด 100", id)).text).toContain("฿100.00");
  });
});

describe("a button", () => {
  test("settles what was in doubt, once", async () => {
    const { id } = await addTransaction(chat.db, shop, {
      status: "needs_review",
      doubts: [{ field: "total", why: "unclear" }],
    });
    expect((await tap(`confirm:${id}`)).words[0]).toContain("✅ ยืนยันแล้ว");
    expect(await entries()).toMatchObject([{ status: "saved", doubts: [] }]);
    await tap(`confirm:${id}`);
    expect(await history()).toHaveLength(1);
  });

  test("marks a bill as paid", async () => {
    const { id } = await addTransaction(chat.db, shop, { paid: false, kind: "invoice" });
    expect((await tap(`paid:${id}`)).words[0]).not.toContain("จ่ายแล้ว");
    expect(await entries()).toMatchObject([{ paid: true }]);
  });

  test("speaks of money that came in on an income", async () => {
    const { id } = await addTransaction(chat.db, shop, {
      direction: "income",
      categoryId: shop.incomeCategoryId,
      kind: "invoice",
      paid: false,
    });
    await tap(`delete:${id}`);
    expect((await tap(`restore:${id}`)).words[0]).toContain("ได้เงินแล้ว");
  });

  test("deletes only once", async () => {
    const { id } = await addTransaction(chat.db, shop);
    await tap(`delete:${id}`);
    const [{ deletedAt }] = await entries();
    expect((await tap(`delete:${id}`)).words[0]).toContain("เลิกทำ");
    expect((await entries())[0].deletedAt).toEqual(deletedAt);
    expect(await history()).toHaveLength(1);
  });

  test("on the card of a deleted entry offers to bring it back", async () => {
    const { id } = await addTransaction(chat.db, shop, {
      status: "needs_review",
      doubts: [{ field: "total", why: "unclear" }],
      deletedAt: new Date(),
    });
    for (const action of ["confirm", "paid", "edit"]) {
      expect((await tap(`${action}:${id}`)).words[0]).toContain("เลิกทำ");
    }
    expect(await entries()).toMatchObject([{ status: "needs_review" }]);
  });

  test("explains how to correct", async () => {
    const { id } = await addTransaction(chat.db, shop);
    expect((await tap(`edit:${id}`)).text).toContain("ยอด 1,248");
  });

  test.each(["", "delete", "delete:1", "explode:00000000-0000-4000-8000-000000000000"])(
    "that we never made (%j) does nothing",
    async (data) => {
      await addTransaction(chat.db, shop);
      expect((await tap(data)).text).not.toBe("");
      expect(await history()).toEqual([]);
    },
  );
});

describe("a message that was taken back", () => {
  const unsend = (messageId: string) => chat.send(shop.sender, { type: "unsend", messageId });

  test("takes its entry and its picture with it, and says so", async () => {
    chat.ai.answers = [sampleRaw()];
    const { events } = await chat.send(shop.sender, { type: "image", bytes: await makePhoto() });
    const { id } = (events[0] as unknown as { message: { id: string } }).message;
    const { words } = await unsend(id);
    expect(words[0]).toEqual(expect.arrayContaining(["🗑 คุณยกเลิกข้อความ จึงลบรายการนี้แล้ว", "เลิกทำ"]));
    expect(await entries()).toMatchObject([{ fileId: null, deletedAt: expect.any(Date) }]);
    expect(chat.stored.size).toBe(0);
    expect(await chat.db.select().from(files)).toEqual([]);
  });

  test("while it waits to be read is never read, and leaves nothing behind", async () => {
    chat.ai.answers = ["api", sampleRaw()];
    const { events } = await chat.send(shop.sender, { type: "image", bytes: await makePhoto() });
    const { id } = (events[0] as unknown as { message: { id: string } }).message;
    expect(chat.stored.size).toBe(1);
    expect((await unsend(id)).words).toEqual([]);
    await chat.later();
    expect(chat.ai.calls).toBe(1);
    expect(await entries()).toEqual([]);
    expect(chat.stored.size).toBe(0);
    expect(await chat.db.select().from(files)).toEqual([]);
  });

  test("in the very moment in which it is read is cleaned up afterwards", async () => {
    chat.ai.answers = [sampleRaw()];
    const { readBill } = chat.deps;
    const event = chat.line.messaging.event(shop.sender, { type: "image", bytes: await makePhoto() });
    const { id } = (event as unknown as { message: { id: string } }).message;
    chat.deps.readBill = async (bytes, ctx) => {
      expect((await unsend(id)).words).toEqual([]);
      return readBill(bytes, ctx);
    };
    try {
      await receive(chat.db, [toIncoming(event)!]);
      await chat.run();
    } finally {
      chat.deps.readBill = readBill;
    }
    expect(await entries()).toMatchObject([{ deletedAt: null }]);
    await chat.later();
    expect(await entries()).toMatchObject([{ deletedAt: expect.any(Date), fileId: null }]);
    expect(chat.stored.size).toBe(0);
  });

  test("that never became an entry is forgotten without a word", async () => {
    expect((await unsend("unknown")).words).toEqual([]);
    await chat.later();
    expect(await chat.later()).toMatchObject({ done: 1 });
    expect(chat.seenBy(shop.sender).at(-1)?.join() ?? "").not.toContain("ไม่สำเร็จ");
  });
});

test.each([{ type: "sticker" }, { type: "follow" }] as const)("%j gets a friendly answer", async (doing) => {
  expect((await chat.send(shop.sender, doing)).text).toContain("ส่งรูปบิล");
});

describe("an older correction never takes the place of a newer one", () => {
  const total = async () => (await entries())[0].total;

  test("when its answer did not get through", async () => {
    const card = (await type("กาแฟ 65")).ids[0];
    chat.line.messaging.state.failures = [500];
    await type("ยอด 70", card);
    await type("ยอด 80", card);
    await chat.later();
    expect(await total()).toBe(8000);
  });

  test("when a deleted entry was brought back in the meantime", async () => {
    const { ids } = await type("กาแฟ 65");
    const [{ id }] = await entries();
    chat.line.messaging.state.failures = [500];
    await type("ลบ", ids[0]);
    await tap(`restore:${id}`);
    await chat.later();
    expect(await entries()).toMatchObject([{ deletedAt: null }]);
  });

  test("when it reaches us late", async () => {
    const card = (await type("กาแฟ 65")).ids[0];
    const late = toIncoming(
      chat.line.messaging.event(shop.sender, { type: "text", text: "ยอด 70", replyTo: card }, { at: Date.now() - 1000 }),
    )!;
    await type("ยอด 80", card);
    const before = chat.line.messaging.state.sent.length;
    await receive(chat.db, [late]);
    await chat.run();
    expect(await total()).toBe(8000);
    const [words] = chat.seenBy(shop.sender, before);
    expect(words).toContain("฿80.00");
    expect(words).not.toContain("✏️ แก้ไขแล้ว");
  });
});

test("an entry without an amount cannot be confirmed", async () => {
  chat.ai.answers = ["schema"];
  const { ids } = await chat.send(shop.sender, { type: "image", bytes: await makePhoto() });
  const { text } = await type("ถูกต้อง", ids[0]);
  expect(text).toContain("ยังขาดยอดเงิน");
  expect(text).not.toContain("ยืนยันแล้ว");
});
