import type { ReactNode } from "react";
import { Clip } from "@/components/clip";
import { Paper } from "@/components/paper";
import { Seen } from "@/components/seen";
import { cardOf } from "@/chat/actions";
import type { EntryView } from "@/entries/entry";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";
import { COFFEE, COFFEE_CHANGED, READ_BILLS } from "@/site/examples";

/** What somebody types in the chat. */
export const Said = ({ children }: { children: ReactNode }) => (
  <span className="inline-block rounded-[1.1rem_1.1rem_0.2rem_1.1rem] border-[1.5px] border-ink bg-paper px-4 py-1.5">{children}</span>
);

/** A talk with the bot, one message after the other, in its own words. */
export const Chat = () => (
  <Seen className="space-y-4">
    <Line mine after={0}>
      <Paper of="mhuay" alt="รูปบิลของเจ๊หมวยผักสด" className="w-36 rotate-2" />
    </Line>
    <Line after={900}>
      <Card entry={READ_BILLS.mhuay} />
    </Line>
    <Line mine after={2000}>
      <Said>กาแฟ 65</Said>
    </Line>
    <Line after={2700}>
      <Card entry={COFFEE} short />
    </Line>
    <Line mine after={3700}>
      <Said>{COFFEE_CHANGED.type}</Said>
    </Line>
    <Line after={4400}>
      <Card entry={COFFEE_CHANGED.entry} title="✏️ แก้ไขแล้ว" short />
    </Line>
  </Seen>
);

const Line = ({ mine = false, after, children }: { mine?: boolean; after: number; children: ReactNode }) => (
  <div className={`flex ${mine ? "justify-end" : ""}`}>
    <div style={{ "--after": `${after}ms` }} className={`animate-pop ${mine ? "origin-bottom-right" : "w-[17rem] max-w-[85%] origin-bottom-left"}`}>
      {children}
    </div>
  </div>
);

/** As it looks in LINE, in short. */
function Card({ entry, title, short = false }: { entry: EntryView; title?: string; short?: boolean }) {
  const card = cardOf(entry, title);
  if (card.kind !== "card") return null;
  return (
    <div className="border-[1.5px] border-ink px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{card.title}</p>
          <p className="text-2xl font-bold tabular-nums">฿{formatBaht(entry.total ?? 0)}</p>
          <p>{entry.vendorName ?? entry.description}</p>
        </div>
        <Clip pose="done" className="w-16 shrink-0" />
      </div>
      {!short && (
        <p className="text-sm text-quiet">
          {formatThaiDate(entry.docDate)}
          <br />
          {entry.category}
        </p>
      )}
    </div>
  );
}
