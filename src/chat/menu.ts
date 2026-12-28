import type { Actor } from "@/auth/actor";
import { actionText, type MenuAction } from "@/chat/actions";
import type { ChatDeps } from "@/chat/handle";
import { monthText, nextMonthName, quotaText, refusal, SAY } from "@/chat/texts";
import type { Answer, Button } from "@/chat/types";
import { withScope } from "@/db/scope";
import { billLimits } from "@/entries/limits";
import { monthTotals } from "@/entries/month";
import { addMonths, todayInBangkok } from "@/lib/thai-date";

/** What people may type instead of opening the menu. */
const WORDS: Record<string, MenuAction> = {
  วิธีส่งบิล: "how",
  วิธีใช้: "how",
  สรุปเดือนนี้: "month",
  เดือนนี้: "month",
  สรุป: "month",
  สรุปเดือนที่แล้ว: "last-month",
  สรุปเดือนก่อน: "last-month",
  // What the button "เดือนที่แล้ว" shows in the chat as their own words.
  เดือนที่แล้ว: "last-month",
  เดือนก่อน: "last-month",
  เปิดเว็บ: "web",
  เว็บ: "web",
  โควตาคงเหลือ: "quota",
  โควตา: "quota",
  ช่วยเหลือ: "help",
  help: "help",
};

export const menuWord = (text: string): MenuAction | null => {
  const word = text.trim().toLowerCase();
  return Object.hasOwn(WORDS, word) ? WORDS[word] : null;
};

export async function answerMenu(
  { db, webLink }: ChatDeps,
  actor: Actor,
  action: MenuAction,
): Promise<Answer[]> {
  const { userId, businessId } = actor;
  switch (action) {
    case "how":
      return [SAY.howToSend];
    case "help":
      return [SAY.help];
    case "web":
      return [{ kind: "text", text: "ดูรายการทั้งหมดได้บนเว็บ", buttons: [{ label: "เปิดเว็บ", url: webLink("/app"), main: true }] }];
    case "quota": {
      const { quota, used, reached } = await withScope(db, { userId }, (tx) => billLimits(tx, businessId));
      const refused = refusal(actor, webLink);
      const left = quotaText(quota, used, nextMonthName(todayInBangkok()));
      return [left, ...(refused ? [refused] : reached === "budget" ? [SAY.readsNoBills] : [])];
    }
    case "month":
    case "last-month": {
      const thisMonth = todayInBangkok().slice(0, 7);
      const month = action === "month" ? thisMonth : addMonths(thisMonth, -1);
      const totals = await withScope(db, { userId }, (tx) => monthTotals(tx, businessId, month));
      const more: Button[] = action === "month" ? [{ label: "เดือนที่แล้ว", action: actionText({ do: "last-month" }) }] : [];
      return [monthText(month, totals, webLink(`/app?month=${month}`), more)];
    }
  }
}
