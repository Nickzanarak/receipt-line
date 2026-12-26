import { describe, expect, test } from "vitest";
import { type NoteAnswer, noteReader, trustedItems } from "@/bill/note-reader";
import { createAi } from "@/bill/readers";
import { scriptedFetch } from "../../tests/helpers/bill-reader";

const ctx = { today: "2026-12-26", categories: { expense: ["ขนส่ง", "อื่นๆ"], income: ["ขายสินค้า", "อื่นๆ"] } };
const item = (change: Partial<NoteAnswer["items"][number]> = {}): NoteAnswer["items"][number] => ({
  description: "กาแฟ",
  amount: "120",
  direction: "income",
  category: "ขายสินค้า",
  date: null,
  ...change,
});

test("asks the same AI as for bills, without a picture", async () => {
  const { fetch, sent } = scriptedFetch({
    body: {
      choices: [{ index: 0, finish_reason: "stop", message: { content: JSON.stringify({ items: [item()] }) } }],
      usage: { prompt_tokens: 300, completion_tokens: 40 },
    },
  });
  const ai = createAi({ env: { OPENAI_API_KEY: "k" }, model: "gpt-6-luna", effort: "none", fetch });
  const { items, usage } = await noteReader(ai).read("ขายกาแฟ 120", ctx);
  expect(items).toEqual([item()]);
  expect(usage).toMatchObject({ inputTokens: 300, outputTokens: 40 });
  expect(sent[0].body.messages[1].content).toEqual([{ type: "text", text: expect.stringContaining("ขายกาแฟ 120") }]);
  expect(sent[0].body.messages[1].content[0].text).toContain("ขนส่ง");
});

describe("an answer of the AI is only used", () => {
  const trust = (text: string, ...items: NoteAnswer["items"]) => trustedItems(text, items, ctx.today);

  test("with an amount that the person really wrote", () => {
    expect(trust("ขายกาแฟ 1,120.50", item({ amount: "1120.50" }))).toMatchObject([{ total: 112050 }]);
    expect(trust("ขายกาแฟ ๑๒๐", item())).toMatchObject([{ total: 12000 }]);
    expect(trust("ขายกาแฟ 100", item())).toEqual([]);
    expect(trust("ขายกาแฟ 1200", item())).toEqual([]);
    expect(trust("ขายกาแฟ", item({ amount: "" }))).toEqual([]);
    expect(trust("ขายกาแฟ -5", item({ amount: "-5" }))).toEqual([]);
    // Five thousand is not five.
    for (const text of ["ค่าเช่า 5 พัน", "ค่าเช่า 5k", "ค่าเช่า 5 หมื่น", "5ร้อย"]) {
      expect(trust(text, item({ amount: "5" }))).toEqual([]);
    }
    expect(trust("โทร 081 234 5678", item({ amount: "234" }))).toEqual([]);
    expect(trust("โทร 081-234 5678", item({ amount: "5678" }))).toEqual([]);
  });

  test("with as many amounts as the person wrote", () => {
    expect(trust("กาแฟ 120", item(), item())).toEqual([]);
    expect(trust("กาแฟ 120 ชา 120", item(), item())).toHaveLength(2);
  });

  test("with a day that can be right", () => {
    const days = ["2026-12-24", "2026-12-27", "2025-01-01", "2026-02-31", "hello", null].map(
      (date) => trust("กาแฟ 120", item({ date }))[0].docDate,
    );
    expect(days).toEqual(["2026-12-24", ...Array(5).fill("2026-12-26")]);
  });

  test("with the day the person named, also when the AI passed over it", () => {
    const day = (text: string, ...items: NoteAnswer["items"]) => trust(text, ...items).map(({ docDate }) => docDate);
    expect(day("ขายกาแฟ 120 เมื่อวาน", item())).toEqual(["2026-12-25"]);
    expect(day("เมื่อวานซืนขายกาแฟ 120", item())).toEqual(["2026-12-24"]);
    expect(day("เมื่อวานขายกาแฟ 120", item({ date: "2026-12-20" }))).toEqual(["2026-12-20"]);
    // Which of the two was yesterday?
    expect(day("กาแฟ 120 เมื่อวาน ชา 120", item(), item())).toEqual(["2026-12-26", "2026-12-26"]);
  });

  test("as not paid when the message says so, unless it can mean one of several", () => {
    expect(trust("ขายกาแฟ 120", item())).toMatchObject([{ paid: true }]);
    expect(trust("ขายกาแฟ 120 ยังไม่ได้เงิน", item())).toMatchObject([{ paid: false }]);
    expect(trust("กาแฟ 120 ชา 120 ค้างจ่าย", item(), item())).toEqual([]);
  });

  test("with a description", () => {
    expect(trust("120", item({ description: " " }))).toEqual([]);
  });
});
