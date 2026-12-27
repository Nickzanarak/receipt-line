import type { LineApi } from "../../src/channels/line/api";
import { toMessages } from "../../src/channels/line/card";
import { installMenu } from "../../src/channels/line/menu";
import { cardOf, duplicateCard } from "../../src/chat/actions";
import { inviteToSignUp, monthText } from "../../src/chat/texts";
import type { EntryView } from "../../src/entries/entry";

interface Options {
  /** Where our site is, "https://…". */
  site: string;
  /** The picture of the menu. */
  picture: Uint8Array;
  /** Opens our site inside LINE. */
  webAddress: string;
}

/** Connects the Official Account with our site. Returns what the owner still has to do. */
export async function setUpLine(api: LineApi, { site, picture, webAddress }: Options): Promise<string[]> {
  if (!URL.canParse(site) || new URL(site).protocol !== "https:") {
    throw new Error("ที่อยู่เว็บต้องขึ้นต้นด้วย https://");
  }
  // LINE looks at our cards without sending them to anybody.
  await api.call("POST", "/v2/bot/message/validate/reply", { messages: toMessages(examples(webAddress), () => webAddress) });

  const endpoint = new URL("/api/line/webhook", site).href;
  await api.call("PUT", "/v2/bot/channel/webhook/endpoint", { endpoint });
  await installMenu(api, picture, webAddress);

  const left: string[] = [];
  const { active } = (await api.call("GET", "/v2/bot/channel/webhook/endpoint")) as { active: boolean };
  if (!active) left.push("เปิดสวิตช์ Use webhook ในแท็บ Messaging API ของ LINE Developers Console");
  const test = (await api.call("POST", "/v2/bot/channel/webhook/test", { endpoint })) as {
    success: boolean;
    statusCode: number;
  };
  if (!test.success) {
    const hint = test.statusCode === 503 ? " (ยังไม่ได้ใส่ค่า LINE_BOT_* ใน Vercel หรือยังไม่ได้ deploy ใหม่)" : "";
    left.push(`เว็บยังไม่รับข้อความจาก LINE ได้รหัส ${test.statusCode}${hint}`);
  }
  return left;
}

/** One answer of every shape. LINE takes five at a time. */
function examples(webAddress: string) {
  const entry: EntryView = {
    id: "00000000-0000-4000-8000-000000000000",
    status: "needs_review",
    direction: "expense",
    kind: "invoice",
    docDate: "2026-12-26",
    vendorName: "ร้านตัวอย่าง",
    description: "รายการตัวอย่าง",
    docNumber: "INV-1",
    total: 128400,
    vat: 8400,
    currency: "THB",
    originalTotalText: null,
    paid: false,
    doubts: [{ field: "total", why: "unclear" }],
    category: "อื่นๆ",
    deleted: false,
  };
  const totals = { income: 1, expense: 2, net: -1, count: 2, toCheck: 1, unpaid: 1 };
  return [
    cardOf(entry),
    cardOf({ ...entry, status: "incomplete", total: null }),
    duplicateCard(entry, entry),
    inviteToSignUp(webAddress),
    monthText("2026-12", totals, webAddress),
  ];
}
