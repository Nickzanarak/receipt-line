import { z } from "zod";
import type { Answer, Button } from "@/chat/types";
import { KEEP_DAYS } from "@/entries/allowance";
import type { EntryView } from "@/entries/entry";

// What the buttons on our cards and in the menu say to us when somebody taps
// them. Cards stay in the chat for years, so old words must keep working.

const ABOUT_ENTRY = ["confirm", "edit", "paid", "delete", "restore", "add"] as const;
/** "last-month" is not in the menu itself, but below the summary. */
const FROM_MENU = ["how", "month", "last-month", "web", "quota", "help"] as const;
export type MenuAction = (typeof FROM_MENU)[number];

export type Action =
  | { do: (typeof ABOUT_ENTRY)[number]; entryId: string }
  | { do: MenuAction };

export const actionText = (action: Action) =>
  "entryId" in action ? `${action.do}:${action.entryId}` : action.do;

/** Null for anything that no button of ours says. */
export function readAction(text: string): Action | null {
  const [name, id, ...rest] = text.split(":");
  if (rest.length > 0) return null;
  const menu = FROM_MENU.find((known) => known === name);
  if (menu) return id === undefined ? { do: menu } : null;
  const known = ABOUT_ENTRY.find((word) => word === name);
  return known && z.uuid().safeParse(id).success ? { do: known, entryId: id } : null;
}

/** How a person can name an entry when they type instead of replying to its card. */
export const shortName = (entryId: string) => `#${entryId.slice(0, 6)}`;

/** The card of an entry, with the buttons that make sense for it right now. */
export function cardOf(entry: EntryView, title = titleOf(entry)): Answer {
  const button = (name: (typeof ABOUT_ENTRY)[number], label: string): Button => ({
    label,
    action: actionText({ do: name, entryId: entry.id }),
  });
  if (entry.deleted) {
    return { kind: "card", title, entry, buttons: [{ ...button("restore", "เลิกทำ"), main: true }] };
  }
  const edit = `แก้ ${shortName(entry.id)} `;
  const buttons: (Button | false)[] =
    entry.status === "incomplete"
      ? [{ ...button("edit", "ใส่ยอด"), fill: `${edit}ยอด `, main: true }, button("delete", "ลบ")]
      : [
          entry.status === "needs_review" && { ...button("confirm", "ถูกต้อง"), main: true },
          !entry.paid && button("paid", entry.direction === "income" ? "ได้เงินแล้ว" : "จ่ายแล้ว"),
          { ...button("edit", "แก้ไข"), fill: edit },
          button("delete", "ลบ"),
        ];
  return { kind: "card", title, entry, buttons: buttons.filter((b) => b !== false) };
}

/** Shows what is saved already. `copy` waits in the trash until the person wants it too. */
export const duplicateCard = (entry: EntryView, copy: EntryView): Answer => ({
  kind: "card",
  title: "🔁 บันทึกบิลนี้ไว้แล้ว จึงไม่ได้บันทึกซ้ำ",
  entry,
  buttons: [{ label: "บันทึกเพิ่ม", action: actionText({ do: "add", entryId: copy.id }) }],
});

function titleOf({ status, direction, kind, paid, deleted }: EntryView): string {
  if (deleted) return `🗑 ลบแล้ว กู้คืนได้ใน ${KEEP_DAYS} วัน`;
  if (status === "incomplete") return "📎 เก็บบิลไว้แล้ว ยังขาดยอดเงิน";
  if (kind === "invoice" && !paid) return "✅ เก็บใบแจ้งหนี้แล้ว";
  return direction === "income" ? "✅ บันทึกรายรับแล้ว" : "✅ บันทึกรายจ่ายแล้ว";
}
