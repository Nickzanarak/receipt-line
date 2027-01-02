import type { messagingApi } from "@line/bot-sdk";
import type { Answer, Button, Mood } from "@/chat/types";
import type { EntryView } from "@/entries/entry";
import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";
import { site, TEST_ADDRESS } from "@/site/site";

type Box = messagingApi.FlexBox;
type Component = messagingApi.FlexComponent;

// The colours of the website: a black print, a blue pen and the red pen of whoever checks.
const INK = "#1B1B1B";
const MUTED = "#555553";
const BLUE = "#1F3FA8";
const RED = "#B80F18";
/** The sheets of a bill book, as in the picture of the menu. */
const SHEETS: Partial<Record<Mood, string>> = { hello: "#FFDF6B", send: "#FFDF6B", sum: "#FFB9C8", carry: "#B9D6F8", check: "#FFDF6B" };
/** Of the pictures in public/clip. Phones keep those they have until this changes. */
const VERSION = 1;
const NOT_PAID = {
  expense: "ยังไม่ได้จ่าย จึงยังไม่นับเป็นรายจ่าย",
  income: "ยังไม่ได้รับเงิน จึงยังไม่นับเป็นรายรับ",
};
/** A bill can hold any amount of text, a card only 30 KB. */
const MOST_LETTERS = 120;

/** Makes the address under which a page of ours opens from the chat. */
export type WebLink = (path: string) => string;

/** Our answers in the form in which LINE wants its messages. */
export function toMessages(answers: Answer[], webLink: WebLink): messagingApi.Message[] {
  return answers.map((answer) => {
    if (answer.kind === "card") {
      return bubble(previewOf(answer), entryLines(answer, webLink), answer.buttons);
    }
    const { text, buttons = [], mood } = answer;
    if (buttons.length === 0 && !mood) return { type: "text", text };
    return bubble(text, [{ type: "text", text, wrap: true, size: "md", color: INK }], buttons, mood);
  });
}

function bubble(altText: string, contents: Component[], buttons: Button[], mood?: Mood): messagingApi.FlexMessage {
  return {
    type: "flex",
    altText: short(altText, 400),
    contents: {
      type: "bubble",
      size: "mega",
      ...(mood ? { hero: { type: "box", layout: "vertical", paddingTop: "lg", paddingBottom: "sm", backgroundColor: SHEETS[mood], contents: [character(mood, "140px")] } } : {}),
      body: { type: "box", layout: "vertical", spacing: "sm", contents },
      ...(buttons.length > 0 ? { footer: footer(buttons) } : {}),
    },
  };
}

/** Our character, moving. LINE gets the picture itself, so it needs an address that everybody can open. */
const character = (mood: Mood, size: string): messagingApi.FlexImage => ({
  type: "image",
  url: `${site.address ?? TEST_ADDRESS}/clip/${mood}.png?v=${VERSION}`,
  size,
  aspectRatio: "276:300",
  animated: true,
});

function moodOf({ deleted, doubts, total }: EntryView): Mood {
  if (deleted) return "bin";
  return doubts.length > 0 || total === null ? "check" : "done";
}

type Card = Extract<Answer, { kind: "card" }>;

function previewOf({ title, entry }: Card): string {
  const parts = [title, entry.total !== null && `฿${formatBaht(entry.total)}`, entry.vendorName ?? entry.description];
  return parts.filter(Boolean).join(" ");
}

function entryLines({ title, entry }: Card, webLink: WebLink): Component[] {
  const accent = entry.direction === "income" ? BLUE : INK;
  const amount = entry.total === null ? "ยังไม่มียอดเงิน" : `฿${formatBaht(entry.total)}`;
  const rows = [
    row(entry.direction === "income" ? "จาก" : "ร้าน", entry.vendorName),
    row("วันที่", formatThaiDate(entry.docDate)),
    row("หมวด", entry.category),
    row("VAT", entry.vat === null ? null : `฿${formatBaht(entry.vat)}`),
    row("เลขที่", entry.docNumber),
    row("ครบกำหนด", entry.paid || !entry.dueDate ? null : formatThaiDate(entry.dueDate)),
    row("สถานะ", entry.paid ? null : NOT_PAID[entry.direction]),
  ].filter((line) => line !== null);
  // Beside the character there is room for a million, but not in large digits.
  const size = entry.total === null || amount.length > 11 ? "lg" : "xxl";
  const top: Component[] = [
    words(title, { size: "sm", weight: "bold", color: entry.deleted ? MUTED : accent }),
    words(amount, { size, weight: "bold", color: entry.deleted ? MUTED : accent }),
    ...(entry.description ? [words(entry.description, { size: "sm", color: MUTED })] : []),
  ];
  return [
    {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: [
        { type: "box", layout: "vertical", spacing: "sm", justifyContent: "center", contents: top },
        { ...character(moodOf(entry), "72px"), flex: 0, gravity: "center" },
      ],
    },
    { type: "separator", margin: "md", color: INK },
    { type: "box", layout: "vertical", spacing: "sm", margin: "md", contents: rows },
    ...(entry.doubts.length > 0 && !entry.deleted ? [doubtBox(entry)] : []),
    ...(entry.deleted ? [] : [linkTo(entry, webLink)]),
  ];
}

function row(label: string, value: string | null): Box | null {
  if (!value) return null;
  return {
    type: "box",
    layout: "baseline",
    spacing: "md",
    contents: [
      { type: "text", text: label, size: "sm", color: MUTED, flex: 2 },
      { ...words(value, { size: "sm", color: INK }), flex: 6 },
    ],
  };
}

function doubtBox(entry: EntryView): Box {
  return {
    type: "box",
    layout: "vertical",
    spacing: "xs",
    margin: "lg",
    paddingAll: "md",
    cornerRadius: "md",
    borderWidth: "medium",
    borderColor: RED,
    contents: entry.doubts.map((doubt) =>
      words(`⚠ ${doubtText(doubt, entry)}`, { size: "sm", weight: "bold", color: RED }),
    ),
  };
}

function linkTo({ id, kind }: EntryView, webLink: WebLink): messagingApi.FlexText {
  // What was typed has no picture.
  const text = kind === null ? "แก้ทุกช่องในเว็บ" : "ดูรูปบิลและแก้ทุกช่องในเว็บ";
  const action = { type: "uri", label: "เปิดในเว็บ", uri: webLink(`/app/entries/${id}`) } as const;
  return { ...words(text, { size: "sm", color: BLUE }), decoration: "underline", margin: "lg", action };
}

const words = (
  text: string,
  style: Pick<messagingApi.FlexText, "size" | "weight" | "color">,
): messagingApi.FlexText => ({ type: "text", text: short(text), wrap: true, ...style });

function footer(buttons: Button[]): Box {
  return {
    type: "box",
    layout: buttons.length > 3 ? "vertical" : "horizontal",
    spacing: "sm",
    contents: buttons.map((button) => ({
      type: "button",
      height: "sm",
      ...(button.main ? { style: "primary", color: INK } : { style: "secondary" }),
      action: toAction(button),
    })),
  };
}

function toAction(button: Button): messagingApi.Action {
  const { label } = button;
  if ("url" in button) return { type: "uri", label, uri: button.url };
  if ("fill" in button) {
    // The person goes on typing, so nothing is said in their name yet.
    const { action: data, fill: fillInText } = button;
    return { type: "postback", label, data, inputOption: "openKeyboard", fillInText };
  }
  return { type: "postback", label, data: button.action, displayText: label };
}

const short = (text: string, most = MOST_LETTERS) =>
  text.length > most ? `${text.slice(0, most - 1)}…` : text;
