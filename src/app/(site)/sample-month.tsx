import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { formatThaiDate, formatThaiMonthInFull } from "@/lib/thai-date";
import { SAMPLE_LIST } from "@/site/examples";

const sum = (direction: "income" | "expense") =>
  SAMPLE_LIST.filter((entry) => entry.direction === direction).reduce((all, { total }) => all + (total ?? 0), 0);

/** The month on the web, with the entries of the chat above. */
export function SampleMonth() {
  const [income, expense] = [sum("income"), sum("expense")];
  const amount = (label: string, value: number, look: string) => (
    <div>
      <dt className="text-quiet">{label}</dt>
      <dd className={`font-bold tabular-nums ${look}`}>{formatBaht(value)}</dd>
    </div>
  );
  return (
    <figure>
      <div className="rounded-card bg-card p-5 sm:p-7">
        <p className="font-bold">{formatThaiMonthInFull(SAMPLE_LIST[0].docDate.slice(0, 7))}</p>
        <dl className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-2">
          {amount("คงเหลือ (บาท)", income - expense, "text-3xl")}
          {amount("เงินเข้า", income, "text-lg text-income")}
          {amount("เงินออก", expense, "text-lg text-expense")}
        </dl>
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {SAMPLE_LIST.map((entry) => (
            <li key={entry.id} className="flex items-baseline gap-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{entry.vendorName ?? entry.description}</span>
                <span className={`block text-sm ${entry.doubts.length > 0 ? "font-semibold text-check" : "text-quiet"}`}>
                  {entry.doubts.length > 0 ? doubtText(entry.doubts[0], entry) : `${entry.category}, ${formatThaiDate(entry.docDate)}`}
                </span>
              </span>
              <span className={`font-bold tabular-nums ${entry.direction === "income" ? "text-income" : "text-expense"}`}>
                {entry.direction === "income" ? "+" : "−"}
                {formatBaht(entry.total ?? 0)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-3 text-sm text-quiet">ตัวอย่างจากรายการที่แต่งขึ้น</figcaption>
    </figure>
  );
}
