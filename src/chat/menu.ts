import type { Actor } from "@/auth/actor";
import type { MenuAction } from "@/chat/actions";
import type { ChatDeps } from "@/chat/handle";
import { monthText, nextMonthName, quotaText, SAY } from "@/chat/texts";
import type { Answer } from "@/chat/types";
import { withScope } from "@/db/scope";
import { billLimits } from "@/entries/limits";
import { monthTotals } from "@/entries/month";
import { todayInBangkok } from "@/lib/thai-date";

/** What people may type instead of opening the menu. */
const WORDS: Record<string, MenuAction> = {
  วิธีส่งบิล: "how",
  วิธีใช้: "how",
  สรุปเดือนนี้: "month",
  สรุป: "month",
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
  { userId, businessId }: Actor,
  action: MenuAction,
): Promise<Answer[]> {
  switch (action) {
    case "how":
      return [SAY.howToSend];
    case "help":
      return [SAY.help];
    case "web":
      return [{ kind: "text", text: "ดูรายการทั้งหมดได้บนเว็บ", buttons: [{ label: "เปิดเว็บ", url: webLink("/app"), main: true }] }];
    case "quota": {
      const { quota, used } = await withScope(db, { userId }, (tx) => billLimits(tx, businessId));
      return [quotaText(quota, used, nextMonthName(todayInBangkok()))];
    }
    case "month": {
      const month = todayInBangkok().slice(0, 7);
      const totals = await withScope(db, { userId }, (tx) => monthTotals(tx, businessId, month));
      return [monthText(month, totals, webLink("/app"))];
    }
  }
}
