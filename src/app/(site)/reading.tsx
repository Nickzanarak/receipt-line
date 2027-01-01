"use client";

import { useEffect, useState } from "react";
import { Grab } from "@/components/grab";
import { LiveClip } from "@/components/live-clip";
import { type BillName, Paper, sizeOf } from "@/components/paper";
import { type Box, Loop } from "@/components/pen";
import { formatBaht } from "@/lib/money";
import { formatThaiDate } from "@/lib/thai-date";
import { READ_BILLS, READ_ON } from "@/site/examples";

type Mark = { what: string; around: Box; label: [x: number, y: number] };

/** Where things are on the pictures, in their own pixels. In the order in which the pen finds them. */
const SHOWN: { bill: BillName; name: string; marks: Mark[] }[] = [
  {
    bill: "pajaew",
    name: "บิลเงินสดเขียนมือของร้านป้าแจ๋ว",
    marks: [
      { what: "ชื่อร้าน", around: { x: 184, y: 143, w: 148, h: 52 }, label: [92, 92] },
      { what: "วันที่", around: { x: 556, y: 184, w: 326, h: 48 }, label: [786, 168] },
      { what: "ยอดรวม", around: { x: 630, y: 568, w: 146, h: 56 }, label: [778, 606] },
    ],
  },
  {
    bill: "stationery",
    name: "ใบเสร็จร้านเครื่องเขียน",
    marks: [
      { what: "ชื่อร้าน", around: { x: 240, y: 64, w: 304, h: 50 }, label: [482, 58] },
      { what: "วันที่", around: { x: 185, y: 246, w: 172, h: 38 }, label: [482, 222] },
      { what: "VAT", around: { x: 380, y: 527, w: 70, h: 30 }, label: [482, 512] },
      { what: "ยอดรวม", around: { x: 365, y: 567, w: 92, h: 38 }, label: [482, 600] },
    ],
  },
  {
    bill: "supplies",
    name: "ใบกำกับภาษีเต็มรูปหนึ่งหน้า",
    marks: [
      { what: "ชื่อร้าน", around: { x: 223, y: 59, w: 368, h: 56 }, label: [905, 74] },
      { what: "วันที่", around: { x: 170, y: 279, w: 156, h: 44 }, label: [905, 300] },
      { what: "VAT", around: { x: 787, y: 712, w: 78, h: 36 }, label: [905, 690] },
      { what: "ยอดรวม", around: { x: 773, y: 751, w: 98, h: 48 }, label: [905, 806] },
    ],
  },
];
/** As high as the stage is. */
const STAGE = { width: 900, height: 790 };

/** A bill, a pen that goes over it, and the entry that comes out. */
export function Reading() {
  const [{ now, before }, setShown] = useState({ now: 0, before: null as number | null });
  const { bill, name, marks } = SHOWN[now];
  const { total, vat, vendorName, docDate, category } = READ_BILLS[bill];
  const isFirst = before === null;
  // The first bill waits for whoever has just arrived.
  const at = (step: number) => (isFirst ? 1000 : 650) + step * (isFirst ? 600 : 420);
  const step = (what: string) => at(Math.max(0, marks.findIndex((mark) => mark.what === what))) + 350;

  const rows: { label: string; value: string | null; after: number; bold?: true }[] = [
    { label: "ร้าน", value: vendorName, after: step("ชื่อร้าน") },
    { label: "วันที่", value: formatThaiDate(docDate), after: step("วันที่") },
    { label: "VAT", value: vat === null ? "ไม่มีบนบิล" : formatBaht(vat), after: vat === null ? at(1) + 550 : step("VAT") },
    { label: "รายจ่าย", value: formatBaht(total ?? 0), after: step("ยอดรวม"), bold: true },
    { label: "หมวด", value: category, after: at(marks.length) + 100 },
  ];

  return (
    <>
      <div className="min-w-0 [grid-area:bill]">
        <Grab className="relative aspect-[900/790]">
          {before !== null && (
            <div key={`${before} before ${now}`} aria-hidden="true" className="absolute inset-0 animate-toss">
              <OnStage bill={SHOWN[before].bill} alt="" />
            </div>
          )}
          <div key={now} className="absolute inset-0">
            <OnStage bill={bill} alt={`${name} ยอดรวม ${formatBaht(total ?? 0)} บาท`} marks={marks} at={at} />
          </div>
        </Grab>
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p id="other-bills" className="font-pen text-lg text-check">
            ลองใบอื่น
          </p>
          <div role="group" aria-labelledby="other-bills" className="flex gap-2">
            {SHOWN.map((other, i) => (
              <button
                key={other.bill}
                type="button"
                aria-label={other.name}
                aria-pressed={i === now}
                onClick={() => i !== now && setShown({ now: i, before: now })}
                className="group grid h-20 w-16 place-items-center transition-[translate] duration-300 ease-settle hover:-translate-y-1 aria-pressed:-translate-y-1"
              >
                <span className="grid h-full place-items-center border-b-[3px] border-transparent pb-1 transition-colors group-aria-pressed:border-check">
                  <Paper of={other.bill} alt="" className="max-h-15 w-auto max-w-14" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-w-0 max-w-md [grid-area:list]">
        <Reader key={`reader ${now}`} doneAfter={at(marks.length) + 700} />
        <dl key={now} className="border-y-[1.5px] border-ink text-lg">
          {rows.map(({ label, value, after, bold }) => (
            <div key={label} className="grid grid-cols-[5.5rem_1fr] border-b border-line py-1.5 last:border-0">
              <dt className="text-quiet">{label}</dt>
              <dd style={{ "--after": `${after}ms` }} className={`animate-write ${bold ? "font-bold tabular-nums" : ""}`}>
                {value ?? <span className="font-pen text-check">อ่านไม่ออก เว้นไว้ให้คุณเติม</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-quiet">
          บิลแต่งขึ้น แต่นี่คือสิ่งที่ AI ของบอทอ่านได้จริงจากรูป เมื่อ {formatThaiDate(READ_ON)}
        </p>
      </div>
    </>
  );
}

/** Our character stands on the list and writes, until it has everything. */
function Reader({ doneAfter }: { doneAfter: number }) {
  const [isDone, setIsDone] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsDone(true), doneAfter);
    return () => clearTimeout(timer);
  }, [doneAfter]);
  return (
    <div className="flex items-end gap-3">
      <LiveClip pose={isDone ? "done" : "read"} className="-mb-1 h-28 w-[6.4rem]" />
      <p key={String(isDone)} aria-hidden="true" className="animate-write pb-5 font-pen text-xl text-check">
        {isDone ? "จดให้แล้ว" : "ขออ่านแป๊บ…"}
      </p>
    </div>
  );
}

function OnStage({ bill, alt, marks = [], at = () => 0 }: { bill: BillName; alt: string; marks?: Mark[]; at?: (step: number) => number }) {
  const { width, height } = sizeOf(bill);
  // The pen is as thick on a large sheet as on a small one.
  const unit = height / STAGE.height;
  return (
    <div
      data-paper
      style={{ aspectRatio: `${width} / ${height}`, height: `${bill === "pajaew" ? 97 : 100}%` }}
      className="loose relative cursor-grab touch-pan-y select-none active:cursor-grabbing"
    >
      <Paper of={bill} alt={alt} fetchPriority="high" className="size-full animate-drop" />
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
        {marks.map(({ what, around, label: [x, y] }, i) => {
          const edge = around.x + around.w * 0.58;
          return (
            <g key={what}>
              <Loop around={around} after={at(i)} width={4.5 * unit} />
              {x > edge && (
                <path
                  d={`M${edge} ${around.y}C${edge + (x - edge) * 0.5} ${around.y + 6 * unit} ${x - 24 * unit} ${y - 4 * unit} ${x - 8 * unit} ${y - 10 * unit}`}
                  pathLength={1}
                  strokeDasharray={1}
                  strokeWidth={3 * unit}
                  style={{ "--after": `${at(i) + 350}ms` }}
                  className="animate-draw fill-none stroke-check [stroke-linecap:round]"
                />
              )}
              <text x={x} y={y} fontSize={36 * unit} style={{ "--after": `${at(i) + 450}ms` }} className="animate-write fill-check font-pen">
                {what}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
