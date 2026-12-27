import Link from "next/link";
import { BillIcon, PencilIcon } from "@/components/icons";
import type { ListedEntry } from "@/entries/list-entries";
import { doubtText } from "@/entries/words";
import { formatBaht } from "@/lib/money";

/** One line of the list, which opens the entry. `back` is how to find this list again. */
export function EntryRow({ entry, back }: { entry: ListedEntry; back: string }) {
  const { id, direction, vendorName, description, total, paid, picture } = entry;
  const sign = direction === "income" ? "+" : "−";
  return (
    <li>
      <Link
        href={`/app/entries/${id}?${new URLSearchParams({ back })}`}
        prefetch={false}
        className="grid min-h-18 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5"
      >
        <span className="relative grid h-15 w-13 place-items-center overflow-hidden rounded-lg bg-paper text-brand">
          {entry.kind === null ? <PencilIcon /> : <BillIcon />}
          {picture && (
            // Our own small picture, only for its owner: nothing for next/image to do.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/files/${id}/small`}
              alt=""
              loading="lazy"
              width={52}
              height={60}
              className="absolute inset-0 size-full object-cover"
            />
          )}
        </span>
        <span>
          <span className="line-clamp-2 font-semibold break-words">{vendorName ?? description}</span>
          <Detail entry={entry} />
        </span>
        <span
          className={`text-right font-bold tabular-nums ${
            !paid ? "text-quiet" : direction === "income" ? "text-income" : "text-expense"
          }`}
        >
          {total === null ? "ใส่ยอด" : `${paid ? sign : ""}${formatBaht(total)}`}
        </span>
      </Link>
    </li>
  );
}

function Detail({ entry }: { entry: ListedEntry }) {
  const { doubts, paid, direction, category } = entry;
  if (doubts.length > 0) {
    const more = doubts.length > 1 ? ` และอีก ${doubts.length - 1} จุด` : "";
    return (
      <span className="line-clamp-2 text-sm font-semibold text-check">
        {doubtText(doubts[0], entry)}
        {more}
      </span>
    );
  }
  return (
    <span className="block truncate text-sm text-quiet">
      {paid ? category : direction === "income" ? "ยังไม่ได้รับเงิน จึงยังไม่นับ" : "ยังไม่จ่าย จึงยังไม่นับ"}
    </span>
  );
}
