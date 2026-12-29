import { Grab } from "@/components/grab";
import { type BillName, Paper } from "@/components/paper";
import { Seen } from "@/components/seen";
import { formatBaht } from "@/lib/money";
import { READ_BILLS } from "@/site/examples";

// Each at the size that it has on a desk, next to the others.
const BILLS: { bill: BillName; name: string; width: string; tilt: number }[] = [
  { bill: "stationery", name: "ร้านเครื่องเขียน ดินสอไม้", width: "min(190px, 35vw)", tilt: -2 },
  { bill: "transport", name: "หจก. ภูผาขนส่ง, ใบกำกับภาษี", width: "min(290px, 42vw)", tilt: 1.5 },
  { bill: "mhuay", name: "เจ๊หมวยผักสด", width: "min(246px, 42vw)", tilt: -1 },
  { bill: "restaurant", name: "ครัวริมคลอง, กระดาษยับ", width: "min(176px, 33vw)", tilt: 3 },
  { bill: "pajaew-eggs", name: "ป้าแจ๋วอีกแล้ว ไข่ไก่ 5 แผง", width: "min(230px, 42vw)", tilt: -2.5 },
  { bill: "hardware", name: "ร้านวัสดุ ช่างเมฆ, ถ่ายที่มืด", width: "min(200px, 37vw)", tilt: 2 },
  { bill: "electrician", name: "ช่างเอก การไฟฟ้า", width: "min(260px, 42vw)", tilt: -1.5 },
  { bill: "minimart", name: "มินิมาร์ท ฟ้าใส", width: "min(180px, 33vw)", tilt: 2.5 },
];

/** More bills, as they come in a shop. They fall on the page, and a mouse can move them. */
export const Gallery = () => (
  <Seen>
    <Grab>
      <ul className="flex flex-wrap items-end gap-x-[clamp(1.25rem,2.4vw,2.25rem)] gap-y-11 lg:justify-between text-base leading-normal">
        {BILLS.map(({ bill, name, width, tilt }, i) => (
          <li key={bill} style={{ width }}>
            <div
              data-paper
              style={{ "--tilt": `${tilt}deg`, "--i": i % 5, "--dx": `${tilt * 2}rem`, "--spin": `${tilt * -9}deg` }}
              className="loose relative animate-drop cursor-grab active:cursor-grabbing"
            >
              <Paper of={bill} alt="" loading="lazy" className="w-full" />
            </div>
            <p className="mt-3">{name}</p>
            <p style={{ "--i": i % 5, "--after": "0.5s" }} className="animate-roll font-bold tabular-nums">
              {formatBaht(READ_BILLS[bill].total ?? 0)}
            </p>
          </li>
        ))}
      </ul>
    </Grab>
  </Seen>
);
