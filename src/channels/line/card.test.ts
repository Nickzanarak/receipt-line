import { readFile } from "node:fs/promises";
import { describe, expect, test } from "vitest";
import { DOUBT_REASONS } from "@/entries/words";
import type { Doubt } from "@/bill/check-bill";
import { FIELD_NAMES } from "@/bill/types";
import { toMessages } from "@/channels/line/card";
import type { Answer, Button, Mood } from "@/chat/types";
import type { EntryView } from "@/entries/entry";

const webLink = (path: string) => `https://web.example${path}`;
const messagesFor = (answers: Answer[]) => toMessages(answers, webLink);
const entry: EntryView = {
  id: "5f2c8f0e-0000-4000-8000-000000000000",
  status: "saved",
  direction: "expense",
  kind: "receipt",
  docDate: "2026-12-24",
  vendorName: "ร้านทดสอบ สาขาบางนา",
  description: "ผักและเนื้อ",
  docNumber: null,
  total: 128400,
  vat: 8400,
  currency: "THB",
  originalTotalText: null,
  paid: true, dueDate: null,
  category: "วัตถุดิบ/สินค้าเพื่อขาย",
  doubts: [],
  deleted: false,
};
const card = (change: Partial<EntryView> = {}, buttons: Button[] = []): Answer => ({
  kind: "card",
  title: "บันทึกรายจ่ายแล้ว",
  entry: { ...entry, ...change },
  buttons,
});
/** Every text on the card, from top to bottom. */
const wordsOf = (answer: Answer): string[] => {
  const found: string[] = [];
  JSON.stringify(messagesFor([answer])[0], (key, value) => {
    if ((key === "text" || key === "label") && typeof value === "string") found.push(value);
    return value;
  });
  return found;
};

test("plain words stay a plain message", () => {
  expect(messagesFor([{ kind: "text", text: "ได้ครับ" }])).toEqual([{ type: "text", text: "ได้ครับ" }]);
});

describe("our character", () => {
  /** The moving pictures on a message. */
  const picturesOf = (answer: Answer): string[] => {
    const found: string[] = [];
    JSON.stringify(messagesFor([answer])[0], (_, value) => {
      if (value?.type === "image" && value.animated) found.push(new URL(value.url).pathname);
      return value;
    });
    return found;
  };

  test("shows how it went with an entry", () => {
    expect(picturesOf(card())).toEqual(["/clip/done.png"]);
    expect(picturesOf(card({ doubts: [{ field: "total", why: "unclear" }] }))).toEqual(["/clip/check.png"]);
    expect(picturesOf(card({ total: null, status: "incomplete" }))).toEqual(["/clip/check.png"]);
    expect(picturesOf(card({ deleted: true, doubts: [{ field: "total", why: "unclear" }] }))).toEqual(["/clip/bin.png"]);
  });

  test("stands above an answer that asks for it, with the same words", () => {
    const answer: Answer = { kind: "text", text: "สวัสดี", mood: "hello" };
    expect(picturesOf(answer)).toEqual(["/clip/hello.png"]);
    expect(wordsOf(answer)).toEqual(["สวัสดี"]);
    expect(messagesFor([answer])[0]).toMatchObject({ type: "flex", altText: "สวัสดี" });
  });

  test("has a picture that LINE can play for every mood", async () => {
    const moods: Record<Mood, true> = { hello: true, send: true, sum: true, carry: true, done: true, check: true, bin: true };
    for (const mood of Object.keys(moods)) {
      const file = await readFile(`public/clip/${mood}.png`);
      expect(file.byteLength, mood).toBeLessThan(300 * 1024);
      expect(file.includes("acTL"), `${mood} moves`).toBe(true);
    }
  });
});

describe("a card", () => {
  test("shows what matters", () => {
    expect(wordsOf(card())).toEqual([
      "บันทึกรายจ่ายแล้ว",
      "฿1,284.00",
      "ผักและเนื้อ",
      "ร้าน",
      "ร้านทดสอบ สาขาบางนา",
      "วันที่",
      "24 ธ.ค. 2569",
      "หมวด",
      "วัตถุดิบ/สินค้าเพื่อขาย",
      "VAT",
      "฿84.00",
      "ดูรูปบิลและแก้ทุกช่องในเว็บ",
      "เปิดในเว็บ",
    ]);
  });

  test("leads to its page on the web, unless it is in the trash", () => {
    const uri = `https://web.example/app/entries/${entry.id}`;
    expect(JSON.stringify(messagesFor([card()]))).toContain(uri);
    expect(JSON.stringify(messagesFor([card({ deleted: true })]))).not.toContain(uri);
    // Something typed has no picture.
    expect(wordsOf(card({ kind: null }))).toContain("แก้ทุกช่องในเว็บ");
  });

  test("leaves out what the bill does not have, and adds what is unusual", () => {
    const words = wordsOf(card({ vendorName: null, vat: null, docNumber: "INV-1", paid: false }));
    expect(words).not.toContain("ร้าน");
    expect(words).not.toContain("VAT");
    expect(words).toEqual(expect.arrayContaining(["เลขที่", "INV-1", "ยังไม่ได้จ่าย จึงยังไม่นับเป็นรายจ่าย"]));
  });

  test("names each doubt", () => {
    const doubts: Doubt[] = [
      { field: "docNumber", why: "unclear" },
      { field: "docDate", why: "old_date" },
    ];
    expect(wordsOf(card({ doubts }))).toEqual(
      expect.arrayContaining(["⚠ เลขที่เอกสาร อ่านไม่ชัด", "⚠ วันที่ เก่ากว่า 1 ปี"]),
    );
  });

  test("says so when there is no amount yet", () => {
    expect(wordsOf(card({ total: null, status: "incomplete" }))).toContain("ยังไม่มียอดเงิน");
  });

  test("tells the most important in the preview of the chat", () => {
    expect(messagesFor([card()])[0]).toMatchObject({
      type: "flex",
      altText: "บันทึกรายจ่ายแล้ว ฿1,284.00 ร้านทดสอบ สาขาบางนา",
    });
  });

  test("stays within LINE's limits with the longest texts and every doubt", () => {
    const long = "ก".repeat(5000);
    const doubts = FIELD_NAMES.flatMap((field) => DOUBT_REASONS.map((why) => ({ field, why }))).slice(0, 15);
    const buttons = [1, 2, 3].map((i) => ({ label: "ถูกต้อง", action: "x".repeat(200) + i }));
    const [message] = messagesFor([
      card({ vendorName: long, description: long, docNumber: long, category: long, doubts }, buttons),
    ]) as { altText: string; contents: unknown }[];
    expect(Buffer.byteLength(JSON.stringify(message.contents))).toBeLessThan(30_000);
    expect(message.altText.length).toBeLessThanOrEqual(1500);
  });
});

describe("a button", () => {
  const actionsOf = (...buttons: Button[]) => {
    const found: unknown[] = [];
    JSON.stringify(messagesFor([{ kind: "text", text: "เลือก", buttons }]), (key, value) => {
      if (key === "action") found.push(value);
      return value;
    });
    return found;
  };

  test("does not shorten the words above it", () => {
    const text = "ก".repeat(900);
    expect(wordsOf({ kind: "text", text, buttons: [{ label: "ตกลง", action: "x" }] })).toContain(text);
  });

  test("answers us, opens the keyboard, or opens a page", () => {
    expect(
      actionsOf(
        { label: "ลบ", action: "delete:1" },
        { label: "แก้ไข", action: "edit:1", fill: "แก้ #1 " },
        { label: "เปิดเว็บ", url: "https://receipts.example/app" },
      ),
    ).toEqual([
      { type: "postback", label: "ลบ", data: "delete:1", displayText: "ลบ" },
      { type: "postback", label: "แก้ไข", data: "edit:1", inputOption: "openKeyboard", fillInText: "แก้ #1 " },
      { type: "uri", label: "เปิดเว็บ", uri: "https://receipts.example/app" },
    ]);
  });
});
