import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { MENU, menuRequest } from "@/channels/line/menu";
import { readAction } from "@/chat/actions";
import { aiUsage, businesses, transactions } from "@/db/schema";
import { addMonths, formatThaiMonth } from "@/lib/thai-date";
import { addTransaction } from "../../tests/helpers/db";
import { type Chat, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
});
afterAll(() => chat.stop());

const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const thisMonth = today.slice(0, 7);
const tap = (data: string) => chat.send(shop.sender, { type: "button", data });

describe("the menu below the chat", () => {
  const { size, areas } = menuRequest("https://liff.line.me/1-a?next=%2Fapp");

  test("covers its picture without gaps or overlaps", () => {
    const covered = areas.reduce((sum, { bounds }) => sum + bounds.width * bounds.height, 0);
    expect(covered).toBe(size.width * size.height);
    for (const [i, { bounds: a }] of areas.entries()) {
      expect(a.x + a.width).toBeLessThanOrEqual(size.width);
      expect(a.y + a.height).toBeLessThanOrEqual(size.height);
      for (const { bounds: b } of areas.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart).toBe(true);
      }
    }
  });

  test("has the five things of the design, and we know every one", () => {
    expect(MENU.map(({ label }) => label)).toEqual(["วิธีส่งบิล", "สรุปเดือนนี้", "เปิดเว็บ", "โควตาคงเหลือ", "ช่วยเหลือ"]);
    for (const { action } of areas) {
      if (action.type === "postback") expect(readAction(action.data)).not.toBeNull();
      else expect(action).toMatchObject({ type: "uri", uri: "https://liff.line.me/1-a?next=%2Fapp" });
    }
  });
});

describe("what the menu answers", () => {
  test("this month, and what still needs a look", async () => {
    await addTransaction(chat.db, shop, { docDate: today, total: 6500 });
    await addTransaction(chat.db, shop, { docDate: today, total: null, status: "incomplete" });
    await addTransaction(chat.db, shop, { docDate: today, total: 900, paid: false, kind: "invoice" });
    await addTransaction(chat.db, shop, {
      docDate: today, total: 10000, direction: "income", categoryId: shop.incomeCategoryId,
    });
    const { text, buttons } = await tap("month");
    for (const words of ["เงินเข้า ฿100.00", "เงินออก ฿65.00", "คงเหลือ ฿35.00", "ต้องตรวจ 1 รายการ", "ยังไม่จ่าย 1 รายการ"]) {
      expect(text).toContain(words);
    }
    // Read weeks later, it still opens the month that it is about.
    expect(buttons).toMatchObject([{ uri: `https://receipts.example/app?month=${thisMonth}` }, { label: "เดือนที่แล้ว", data: "last-month" }]);
  });

  test.each([
    ["the button", () => tap("last-month")],
    ["สรุปเดือนที่แล้ว", () => chat.send(shop.sender, { type: "text", text: "สรุปเดือนที่แล้ว" })],
    ["สรุปเดือนก่อน", () => chat.send(shop.sender, { type: "text", text: "สรุปเดือนก่อน" })],
  ])("last month, asked with %s", async (_, ask) => {
    const month = addMonths(thisMonth, -1);
    await chat.db.delete(transactions).where(eq(transactions.description, "ของเดือนก่อน"));
    await addTransaction(chat.db, shop, { docDate: `${month}-15`, total: 4200, description: "ของเดือนก่อน" });
    const { text, buttons } = await ask();
    expect(text).toContain(`สรุป ${formatThaiMonth(month)}`);
    expect(text).toContain("เงินออก ฿42.00");
    expect(buttons).toMatchObject([{ uri: `https://receipts.example/app?month=${month}` }]);
    expect(buttons).toHaveLength(1);
  });

  test("how many bills are left", async () => {
    await chat.db.insert(aiUsage).values({
      businessId: shop.businessId, model: "m", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1, outcome: "saved",
    });
    expect((await tap("quota")).text).toMatch(/อ่านบิลไปแล้ว 1 จาก 100 ใบ เหลือ 99 ใบ[\s\S]*วันที่ 1 /);
    await chat.db.update(businesses).set({ monthlyQuota: 0 });
    expect((await tap("quota")).text).toContain("เหลือ 0 ใบ");
    await chat.db.update(businesses).set({ monthlyQuota: 100 });
  });

  test.each([
    ["how", "ถ่ายรูปบิล"],
    ["help", "ลบ"],
    ["web", "เปิดเว็บ"],
  ])("%s", async (data, words) => {
    expect((await tap(data)).text).toContain(words);
  });

  test.each([
    ["สรุปเดือนนี้", "เงินเข้า ฿"],
    ["สรุป", "เงินเข้า ฿"],
    ["โควตา", "จาก 100 ใบ"],
    ["วิธีส่งบิล", "ถ่ายรูปบิล"],
    ["ช่วยเหลือ", "ลบ"],
    ["เปิดเว็บ", "เปิดเว็บ"],
  ])("the same to somebody who types %s", async (text, words) => {
    expect((await chat.send(shop.sender, { type: "text", text })).text).toContain(words);
  });

  test("also while the account is suspended", async () => {
    await chat.db.update(businesses).set({ status: "suspended" });
    expect((await tap("month")).text).toContain("เงินเข้า ฿");
    await chat.db.update(businesses).set({ status: "active" });
  });
});

describe("somebody who adds us as a friend", () => {
  test("and is new hears what this is and can sign up", async () => {
    const { text, buttons } = await chat.send("U-new", { type: "follow" });
    expect(text).toContain("สวัสดี");
    expect(text).toContain("รูปบิล");
    expect(buttons).toMatchObject([{ label: "เริ่มใช้งาน", uri: "https://receipts.example/app" }]);
  });

  test("and has signed up is greeted with the name of the business", async () => {
    const { text, buttons } = await chat.send(shop.sender, { type: "follow" });
    expect(text).toContain("ร้านมาลี");
    expect(buttons).toEqual([]);
  });
});
