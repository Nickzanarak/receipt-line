import { Amount } from "@/components/amount";
import { LiveClip } from "@/components/live-clip";
import { Paper } from "@/components/paper";
import { Seen } from "@/components/seen";
import { formatThaiDate, formatThaiMonthInFull } from "@/lib/thai-date";
import { SAMPLE_LIST } from "@/site/examples";

const sum = (direction: "income" | "expense") =>
  SAMPLE_LIST.filter(({ entry }) => entry.direction === direction).reduce((all, { entry }) => all + (entry.total ?? 0), 0);

/** The month on the web. The bills fly from their heap to the lines where they belong. */
export function SampleMonth() {
  const [income, expense] = [sum("income"), sum("expense")];
  const amount = (label: string, value: number, look: string) => (
    <div style={{ "--after": "1.9s" }}>
      <dt className="text-quiet">{label}</dt>
      <dd className={`font-bold ${look}`}>
        <Amount value={value} />
      </dd>
    </div>
  );
  return (
    <Seen>
      <figure className="relative">
        <LiveClip pose="sum" className="absolute -top-4 right-0 hidden h-32 w-29 sm:block" />
        <p className="text-lg font-bold">{formatThaiMonthInFull(SAMPLE_LIST[0].entry.docDate.slice(0, 7))}</p>
        <dl className="mt-2 flex flex-wrap items-end gap-x-9 gap-y-2">
          {amount("คงเหลือ (บาท)", income - expense, "text-4xl")}
          {amount("เงินเข้า", income, "text-xl text-income")}
          {amount("เงินออก", expense, "text-xl text-expense")}
        </dl>
        <ul className="mt-5 border-t-[1.5px] border-ink">
          {SAMPLE_LIST.map(({ entry, bill }, i) => {
            const isIncome = entry.direction === "income";
            const place = { "--i": i, "--dx": `${7 + i * 1.6}rem`, "--dy": `${(SAMPLE_LIST.length - i) * 4.6 - 9}rem`, "--spin": `${i * 11 - 26}deg` };
            const text = { "--after": `${i * 350 + 650}ms` };
            return (
              <li key={entry.id} className="flex min-h-[4.6rem] items-center gap-4 border-b border-line py-2">
                <span className="grid h-13 w-11 shrink-0 place-items-center">
                  {bill && (
                    <span style={place} className="relative z-10 animate-fly">
                      <Paper of={bill} alt="" className="max-h-13 w-auto" />
                    </span>
                  )}
                </span>
                <span style={text} className="min-w-0 flex-1 animate-write">
                  <span className={bill ? "block font-semibold" : "block font-pen text-lg leading-snug text-brand"}>{entry.vendorName ?? entry.description}</span>
                  <span className="block text-sm text-quiet">
                    {entry.category}, {formatThaiDate(entry.docDate)}
                  </span>
                </span>
                <span style={text} className={`animate-write font-bold tabular-nums ${isIncome ? "text-income" : "text-expense"}`}>
                  <Amount value={entry.total ?? 0} sign={isIncome ? "+" : "−"} />
                </span>
              </li>
            );
          })}
        </ul>
        <figcaption className="mt-3 text-sm text-quiet">ตัวอย่างจากรายการที่แต่งขึ้น</figcaption>
      </figure>
    </Seen>
  );
}
