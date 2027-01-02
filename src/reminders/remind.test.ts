import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { ChatChannel } from "@/chat/work";
import { businesses, categories, channelMessages, monthlyEntries, transactions, users } from "@/db/schema";
import { withScope } from "@/db/scope";
import { remind } from "@/reminders/remind";
import { addTransaction } from "../../tests/helpers/db";
import { buttonsOf, type Chat, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
});
afterAll(() => chat.stop());
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  lastDay = "";
  await chat.db.delete(monthlyEntries);
  await chat.db.delete(transactions);
  await chat.db.update(businesses).set({ remindDue: true, monthSummary: true, summarizedMonth: null, status: "active", deleteAfter: null });
  await chat.db.update(users).set({ status: "active" });
});

/** Eight in the morning in Thailand. */
const at = (day: string) => new Date(`${day}T01:00:00Z`);
let lastDay = "";
/** Runs the timer on this day. One list of words for each message that came. */
async function on(day: string, channel: ChatChannel = chat.channel) {
  const before = chat.line.messaging.state.sent.length;
  if (day !== lastDay) chat.line.messaging.state.pushed.clear();
  lastDay = day;
  const counts = await remind({ db: chat.db, channel, webLink: chat.deps.webLink }, at(day));
  const sent = chat.line.messaging.state.sent.slice(before);
  return { counts, words: chat.seenBy(shop.sender, before), text: chat.seenBy(shop.sender, before).flat().join("\n"), buttons: sent.flatMap(({ message }) => buttonsOf(message)), ids: sent.map(({ id }) => id) };
}
const bill = (change: Parameters<typeof addTransaction>[2]) =>
  addTransaction(chat.db, shop, { description: "ค่าของ", total: 240000, paid: false, docDate: "2027-02-10", dueDate: "2027-02-15", ...change });

describe("what has to be paid", () => {
  test("is told the day before, and once more when the day is over", async () => {
    await bill({});
    expect((await on("2027-02-13")).text).toBe("");
    const { text, buttons, counts } = await on("2027-02-14");
    expect(text).toMatch(/พรุ่งนี้ครบกำหนดจ่าย[\s\S]*฿2,400\.00[\s\S]*ค่าของ/);
    expect(buttons.map(({ label }) => label)).toEqual(["จ่ายแล้ว", "เลื่อนวัน", "ตั้งค่าเตือน"]);
    expect(counts).toEqual({ made: 0, told: 1, failed: 0 });
    expect((await on("2027-02-14")).text).toBe("");
    expect((await on("2027-02-15")).text).toBe("");
    expect((await on("2027-02-16")).text).toContain("เลยกำหนดจ่ายมา 1 วัน");
    expect((await on("2027-02-17")).text).toBe("");
  });

  test("that is late already when it is noted down is told once", async () => {
    await bill({ dueDate: "2027-02-10" });
    expect((await on("2027-02-15")).text).toContain("เลยกำหนดจ่ายมา 5 วัน");
    expect((await on("2027-02-16")).text).toBe("");
  });

  test("is not told when it is paid, deleted or has no day", async () => {
    await bill({ paid: true });
    await bill({ deletedAt: new Date() });
    await bill({ dueDate: null });
    expect((await on("2027-02-14")).text).toBe("");
  });

  test("income says so", async () => {
    await bill({ direction: "income", categoryId: shop.incomeCategoryId });
    const { text } = await on("2027-02-15");
    expect(text).toContain("วันนี้ครบกำหนดรับเงิน");
    expect(text).toContain("ได้เงินแล้ว");
  });

  test("can be answered like every card, and its button pays", async () => {
    const { id } = await bill({});
    const { ids, buttons } = await on("2027-02-14");
    expect(await chat.db.select().from(channelMessages).where(eq(channelMessages.externalId, ids[0]))).toMatchObject([{ transactionId: id }]);
    await chat.send(shop.sender, { type: "button", data: buttons[0].data! });
    expect(await chat.db.select().from(transactions)).toMatchObject([{ paid: true }]);
  });

  test("comes in one list when there is a lot", async () => {
    for (let i = 1; i <= 12; i++) await bill({ description: `ค่าของ ${i}`, total: i * 100, dueDate: i === 12 ? "2027-02-10" : "2027-02-15" });
    const { words, text, buttons } = await on("2027-02-14");
    expect(words).toHaveLength(1);
    expect(text).toContain("12 รายการ");
    expect(text).toContain("เลยกำหนดจ่ายมา 4 วัน");
    expect(text).toContain("และอีก 2 รายการ");
    expect(buttons[0].uri).toContain("/app/entries?month=all&status=unpaid");
    expect((await on("2027-02-14")).text).toBe("");
  });

  test("a bill without an amount is told, too", async () => {
    await bill({ total: null, status: "incomplete" });
    expect((await on("2027-02-14")).text).toContain("พรุ่งนี้ครบกำหนดจ่าย");
  });
});

describe("every month", () => {
  test("it is made three days before, and told the day before", async () => {
    await chat.db.insert(monthlyEntries).values({
      businessId: shop.businessId, direction: "expense", description: "ค่าเช่า", categoryId: shop.expenseCategoryId, total: 800000,
      day: 20, nextDate: "2027-02-20", sourceMessageId: "m1", createdBy: shop.userId,
    });
    expect((await on("2027-02-17")).counts).toEqual({ made: 1, told: 0, failed: 0 });
    expect((await on("2027-02-18")).counts).toEqual({ made: 0, told: 0, failed: 0 });
    expect((await on("2027-02-19")).text).toMatch(/พรุ่งนี้ครบกำหนดจ่าย[\s\S]*฿8,000\.00[\s\S]*ค่าเช่า/);
  });

  test("it is made for somebody who wants no reminders", async () => {
    await chat.db.update(businesses).set({ remindDue: false });
    await chat.db.insert(monthlyEntries).values({
      businessId: shop.businessId, direction: "expense", description: "ค่าเช่า", categoryId: shop.expenseCategoryId, total: 800000,
      day: 20, nextDate: "2027-02-20", sourceMessageId: "m2", createdBy: shop.userId,
    });
    expect((await on("2027-02-19")).counts).toEqual({ made: 1, told: 0, failed: 0 });
  });
});

describe("the end of a month", () => {
  const spent = (docDate: string, total: number, change = {}) => addTransaction(chat.db, shop, { docDate, total, paid: true, ...change });

  test("is told on the 1st with the month before, and once", async () => {
    await spent("2026-12-10", 100000);
    await spent("2027-01-10", 150000);
    await spent("2027-01-11", 500000, { direction: "income", categoryId: shop.incomeCategoryId });
    await spent("2027-01-12", 900, { status: "needs_review", doubts: [{ field: "total", why: "unclear" }] });
    await spent("2027-01-13", 700, { paid: false });
    const { text, words, buttons } = await on("2027-02-01");
    expect(words).toHaveLength(1);
    expect(text).toContain("ปิดเดือน ม.ค. 2570");
    expect(text).toContain("เงินเข้า ฿5,000.00");
    expect(text).toContain("เงินออก ฿1,509.00 (มากกว่าเดือนก่อน ฿509.00)");
    expect(text).toContain("คงเหลือ ฿3,491.00");
    expect(text).toContain("ต้องตรวจ 1 รายการ");
    expect(text).toContain("ยังไม่จ่าย 1 รายการ");
    expect(buttons[0].uri).toBe("https://receipts.example/app?month=2027-01");
    expect((await on("2027-02-01")).text).toBe("");
    expect((await on("2027-02-02")).text).toBe("");
  });

  test("names what cost much more than usual", async () => {
    const [transport] = await chat.db.insert(categories).values({ businessId: shop.businessId, direction: "expense", name: "ขนส่ง", position: 1 }).returning();
    for (const month of ["2026-10", "2026-11", "2026-12"]) {
      await spent(`${month}-05`, 100000, { categoryId: transport.id });
      await spent(`${month}-06`, 1000000);
    }
    await spent("2027-01-05", 320000, { categoryId: transport.id });
    await spent("2027-01-06", 1040000);
    const { text } = await on("2027-02-01");
    expect(text).toContain("ขนส่ง ฿3,200.00 มากกว่าปกติ (ปกติเดือนละราว ฿1,000)");
    expect(text).not.toContain("อื่นๆ");
  });

  test("says nothing about what is usual in the first month", async () => {
    await spent("2027-01-05", 320000);
    const { text } = await on("2027-02-01");
    expect(text).not.toMatch(/มากกว่า|น้อยกว่า/);
  });

  test("is made up for in the first days, not later, and not for an empty month", async () => {
    expect((await on("2027-02-01")).text).toBe("");
    await spent("2027-01-05", 320000);
    expect((await on("2027-02-06")).text).toBe("");
    expect((await on("2027-02-05")).text).toContain("ปิดเดือน");
  });

  test("comes in the same message as what has to be paid", async () => {
    await spent("2027-01-05", 320000);
    for (let i = 0; i < 3; i++) await bill({ docDate: "2027-01-20", dueDate: "2027-02-02" });
    const pushes = vi.spyOn(chat.channel, "deliver");
    const { words } = await on("2027-02-01");
    expect(pushes).toHaveBeenCalledOnce();
    pushes.mockRestore();
    expect(words).toHaveLength(4);
    expect(words[0].join()).toContain("ปิดเดือน");
  });
});

describe("who hears nothing", () => {
  beforeEach(async () => {
    await bill({ docDate: "2027-01-20", dueDate: "2027-02-02" });
  });

  test("whoever has turned one of them off hears only of the other", async () => {
    await chat.db.update(businesses).set({ remindDue: false });
    const { text } = await on("2027-02-01");
    expect(text).toContain("ปิดเดือน");
    expect(text).not.toContain("พรุ่งนี้");
    await chat.db.update(businesses).set({ remindDue: true, monthSummary: false, summarizedMonth: null });
    const second = await on("2027-02-01");
    expect(second.text).toContain("พรุ่งนี้");
    expect(second.text).not.toContain("ปิดเดือน");
  });

  test.each([
    ["a suspended business", () => chat.db.update(businesses).set({ status: "suspended" })],
    ["a suspended person", () => chat.db.update(users).set({ status: "suspended" })],
    ["an account that is closed", () => chat.db.update(businesses).set({ deleteAfter: new Date("2027-03-01") })],
  ])("%s", async (_, change) => {
    await change();
    expect((await on("2027-02-01")).counts).toEqual({ made: 0, told: 0, failed: 0 });
  });
});

describe("when LINE does not take it", () => {
  test("it is sent the next time, and others get theirs", async () => {
    const other = await chat.customer("ร้านอื่น");
    await bill({});
    await addTransaction(chat.db, other, { paid: false, dueDate: "2027-02-15", docDate: "2027-02-10" });
    const channel: ChatChannel = {
      ...chat.channel,
      deliver: async (to, answers, key) => {
        if (to.sender === shop.sender) throw new Error("LINE is down");
        return chat.channel.deliver(to, answers, key);
      },
    };
    expect((await on("2027-02-14", channel)).counts).toEqual({ made: 0, told: 1, failed: 1 });
    expect((await on("2027-02-14")).counts).toEqual({ made: 0, told: 1, failed: 0 });
  });

  test("nothing is noted as told when the messages of the month are used up", async () => {
    await bill({});
    const channel: ChatChannel = { ...chat.channel, deliver: async () => "quota_used_up" };
    expect((await on("2027-02-14", channel)).counts).toMatchObject({ told: 0 });
    expect((await on("2027-02-15")).text).toContain("วันนี้ครบกำหนดจ่าย");
  });
});

test("a day that was changed while the message was on its way is told anew", async () => {
  const { id } = await bill({});
  const channel: ChatChannel = {
    ...chat.channel,
    deliver: async (...given) => {
      await chat.db.update(transactions).set({ dueDate: "2027-02-20", reminded: 0 }).where(eq(transactions.id, id));
      return chat.channel.deliver(...given);
    },
  };
  await on("2027-02-14", channel);
  expect((await on("2027-02-19")).text).toContain("พรุ่งนี้ครบกำหนดจ่าย");
});

test("telling somebody does not look like a change of the entry", async () => {
  const { updatedAt } = await bill({});
  await on("2027-02-14");
  expect((await chat.db.select().from(transactions))[0].updatedAt).toEqual(updatedAt);
});

test("only the timer can ask whom to tell", async () => {
  await bill({});
  const ask = sql`select * from private.reminders_due('2027-02-14', 'line')`;
  const count = async (scope: Parameters<typeof withScope>[1]) =>
    withScope(chat.db, scope, async (tx) => ((await tx.execute(ask)) as unknown as { rows: unknown[] }).rows.length);
  expect(await count({ userId: shop.userId })).toBe(0);
  expect(await count({ businessId: shop.businessId })).toBe(0);
  expect(await count({ queue: true })).toBe(1);
});
