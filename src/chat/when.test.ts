import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { monthlyEntries, transactions } from "@/db/schema";
import { addDays, formatThaiDate, todayInBangkok } from "@/lib/thai-date";
import { type Chat, startChat } from "../../tests/helpers/chat";

// What somebody types about when it has to be paid, through the whole bot.

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
});
afterAll(() => chat.stop());
beforeEach(async () => {
  await chat.db.delete(monthlyEntries);
  await chat.db.delete(transactions);
});

const today = todayInBangkok();
const inTenDays = addDays(today, 10);
const typed = `${Number(inTenDays.slice(8))}/${Number(inTenDays.slice(5, 7))}`;
const type = (text: string) => chat.send(shop.sender, { type: "text", text });
const tap = (data: string) => chat.send(shop.sender, { type: "button", data });
const entries = () => chat.db.select().from(transactions);

test("a day until when makes an entry that is not paid", async () => {
  const { text, buttons } = await type(`ค่าของ 2400 ครบกำหนด ${typed}`);
  expect(await entries()).toMatchObject([{ description: "ค่าของ", total: 240000, paid: false, dueDate: inTenDays, docDate: today }]);
  expect(text).toContain("ครบกำหนด");
  expect(text).toContain(formatThaiDate(inTenDays));
  expect(buttons.map(({ label }) => label)).toContain("จ่ายแล้ว");
});

test("an entry that is not paid asks for the day, and takes it from the button", async () => {
  const { buttons } = await type("ค่าของ 2400 ยังไม่จ่าย");
  const ask = buttons.find(({ label }) => label === "ตั้งวันเตือน");
  const { text } = await type(`${ask?.fillInText}${typed}`);
  expect(text).toContain(formatThaiDate(inTenDays));
  expect(await entries()).toMatchObject([{ dueDate: inTenDays, paid: false }]);
});

test("answering its card sets another day, and then it will be told anew", async () => {
  const { ids } = await type(`ค่าของ 2400 ครบกำหนด ${typed}`);
  await chat.db.update(transactions).set({ reminded: 2 });
  await chat.send(shop.sender, { type: "text", text: "ครบกำหนดพรุ่งนี้", replyTo: ids[0] });
  expect(await entries()).toMatchObject([{ dueDate: addDays(today, 1), reminded: 0 }]);
});

test("what is not clear is not saved", async () => {
  for (const text of ["ค่าของ 2400 ครบกำหนดเร็วๆ นี้", `กาแฟ 65 + ค่าของ 2400 ครบกำหนด ${typed}`]) {
    expect((await type(text)).text).toContain("ยังไม่ได้บันทึก");
  }
  expect((await type("ค่าเช่า 8000 ทุกเดือน")).text).toContain("ยังไม่ได้ตั้งรายการประจำ");
  expect((await type("กาแฟ 65 + ค่าเช่า 8000 ทุกวันที่ 5")).text).toContain("ยังไม่ได้ตั้งรายการประจำ");
  expect(await entries()).toEqual([]);
  expect(await chat.db.$count(monthlyEntries)).toBe(0);
});

test("something for every month is set up, and can be ended with its button", async () => {
  const day = Number(inTenDays.slice(8));
  const { text, buttons } = await type(`ค่าเช่า 8000 ทุกวันที่ ${day}`);
  expect(text).toContain(`ค่าเช่า ฿8,000.00 ${day === 31 ? "ทุกสิ้นเดือน" : `ทุกวันที่ ${day}`}`);
  expect(text).toContain(`ครั้งแรก ${formatThaiDate(inTenDays)}`);
  expect(await entries()).toEqual([]);
  expect(await chat.db.select().from(monthlyEntries)).toMatchObject([{ total: 800000, day, nextDate: inTenDays, createdBy: shop.userId }]);
  expect(buttons[0].uri).toBe("https://receipts.example/app/settings/monthly");
  const end = buttons.find(({ label }) => label === "ยกเลิก")!.data!;
  expect((await tap(end)).text).toContain("ยกเลิกรายการประจำ ค่าเช่า แล้ว");
  expect((await tap(end)).text).toContain("ถูกยกเลิกไปแล้ว");
  expect(await chat.db.$count(monthlyEntries)).toBe(0);
});

test("when its day is near, the first one comes along as a card", async () => {
  const { words } = await type(`เงินเดือน 15000 ทุกวันที่ ${Number(today.slice(8))}`);
  expect(words).toHaveLength(2);
  expect(words[1].join()).toContain("จ่ายแล้ว");
  const [entry] = await entries();
  expect(entry).toMatchObject({ dueDate: today, paid: false });
  await tap(`paid:${entry.id}`);
  expect(await chat.db.select().from(transactions).where(eq(transactions.id, entry.id))).toMatchObject([{ paid: true }]);
});
