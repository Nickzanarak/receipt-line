import type { ReactNode } from "react";
import { cardOf } from "@/chat/actions";
import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";
import { SAMPLE_BILL as BILL } from "@/site/examples";

const subtotal = (BILL.total ?? 0) - (BILL.vat ?? 0);

/** A bill goes in, a card comes back. What cannot be read is marked on both. */
export function SampleChat() {
  return (
    <figure className="mx-auto w-full max-w-md">
      <div className="ml-auto w-[78%] rounded-3xl rounded-br-md bg-brand px-6 py-5">
        <Receipt />
      </div>
      <div className="relative -mt-8 mr-auto w-[88%] sm:-mt-14">
        <Card />
      </div>
      <figcaption className="mt-3 text-sm text-quiet">ตัวอย่างจากบิลที่แต่งขึ้น</figcaption>
    </figure>
  );
}

function Receipt() {
  const line = (label: string, value: string, more = "") => (
    <div className={`flex justify-between gap-3 ${more}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  return (
    <div className="-rotate-2 bg-white px-4 pt-4 pb-12 text-[0.8rem] leading-6 sm:pb-16">
      <p className="text-center font-semibold">{BILL.vendorName}</p>
      <p className="mb-2 text-center">ใบกำกับภาษี</p>
      <div className="flex justify-between gap-3">
        <span>เลขที่</span>
        {/* Wet, and nobody can read it. */}
        <span className="rounded bg-check-paper px-2 text-check outline-2 outline-check outline-dashed">
          <span aria-hidden="true" className="select-none blur-[3px]">
            IV69-0417
          </span>
          <span className="sr-only">หมึกเลอะ อ่านไม่ออก</span>
        </span>
      </div>
      {line("วันที่", "24/12/2569")}
      {line("ผักสดและเครื่องปรุง", formatBaht(subtotal), "mt-2 border-t border-dashed border-field pt-2")}
      {line("VAT 7%", formatBaht(BILL.vat ?? 0))}
      {line("รวม", formatBaht(BILL.total ?? 0), "font-bold")}
    </div>
  );
}

function Card() {
  const card = cardOf(BILL);
  if (card.kind !== "card") return null;
  const row = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-[4rem_1fr] gap-3">
      <dt className="text-quiet">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  return (
    <div className="rounded-3xl rounded-bl-md bg-card p-5 shadow-[0_10px_30px_-12px_rgb(15_118_110/0.45)]">
      <p className="text-sm font-bold text-brand">{card.title}</p>
      <p className="text-3xl font-bold tabular-nums">฿{formatBaht(BILL.total ?? 0)}</p>
      <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
        {row("ร้าน", BILL.vendorName)}
        {row("วันที่", formatThaiDate(BILL.docDate))}
        {row("หมวด", BILL.category)}
        {row("VAT", `฿${formatBaht(BILL.vat ?? 0)}`)}
      </dl>
      {BILL.doubts.map((doubt) => (
        <p key={doubt.field} className="mt-4 rounded-lg bg-check-paper px-3 py-2 text-sm text-check">
          ⚠ {doubtText(doubt, BILL)}
        </p>
      ))}
      <p className="mt-4 flex gap-2 text-center text-sm font-semibold">
        {card.buttons.map(({ label, main }) => (
          <span key={label} className={`flex-1 rounded-lg py-2 ${main ? "bg-brand text-white" : "bg-line"}`}>
            {label}
          </span>
        ))}
      </p>
    </div>
  );
}
