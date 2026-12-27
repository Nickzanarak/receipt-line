import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { businesses, transactions } from "@/db/schema";
import { type Chat, makePhoto, startChat } from "../../tests/helpers/chat";

let chat: Chat;
let shop: Awaited<ReturnType<Chat["customer"]>>;
beforeAll(async () => {
  chat = await startChat();
  shop = await chat.customer("ร้านมาลี");
});
afterAll(() => chat.stop());
const closes = (deleteAfter: Date | null) =>
  chat.db.update(businesses).set({ deleteAfter }).where(eq(businesses.id, shop.businessId));

test("an account that is being closed takes nothing, says when it ends and how to keep it", async () => {
  const { buttons: card } = await chat.send(shop.sender, { type: "text", text: "กาแฟ 65" });
  await closes(new Date("2099-01-04T17:00:00Z"));
  const photo = { type: "image", bytes: await makePhoto() } as const;
  for (const doing of [photo, { type: "text", text: "กาแฟ 70" }, { type: "follow" }] as const) {
    const { text, buttons } = await chat.send(shop.sender, doing);
    expect(text).toContain("5 ม.ค. 2642");
    expect(buttons).toMatchObject([{ label: "ยกเลิกการลบ", uri: "https://receipts.example/app/settings/close" }]);
  }
  expect(await chat.db.$count(transactions)).toBe(1);
  expect(chat.stored.size).toBe(0);
  // Looking still works.
  expect((await chat.send(shop.sender, { type: "text", text: "สรุป" })).text).toContain("รายจ่าย ฿65.00");
  expect(card.length).toBeGreaterThan(0);

  await closes(null);
  expect((await chat.send(shop.sender, { type: "text", text: "กาแฟ 70" })).text).toContain("฿70.00");
});
