import Link from "next/link";
import { BillIcon, PencilIcon } from "@/components/icons";
import { DEEPER } from "@/components/turn";
import type { ListedEntry } from "@/entries/list-entries";
import { doubtText, dueText } from "@/entries/words";
import { formatBaht } from "@/lib/money";
import { todayInBangkok } from "@/lib/thai-date";

interface Props {
  entry: ListedEntry;
  /** How to find this list again. */
  back: string;
  /** Its number in the list: they come one after the other. */
  place: number;
}

const addressOf = ({ entry, back }: Props) => `/app/entries/${entry.id}?${new URLSearchParams({ back })}`;
/** From the thirteenth on they come together: nobody waits for a list. */
const LAST_ALONE = 12;

/** One line of the list, which opens the entry. */
export function EntryRow(props: Props) {
  const { entry, place } = props;
  const { vendorName, description, kind } = entry;
  return (
    <li style={{ "--i": Math.min(place, LAST_ALONE) }} className="animate-rise">
      <Link
        href={addressOf(props)}
        prefetch={false}
        transitionTypes={DEEPER}
        className="group grid min-h-18 grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 py-2.5"
      >
        <span className="relative grid h-15 w-13 place-items-center overflow-hidden bg-tray transition-[rotate,scale] duration-300 ease-settle group-hover:scale-110 group-hover:-rotate-4">
          {kind === null ? <PencilIcon className="size-6 text-brand" /> : <BillIcon />}
          <Picture entry={entry} />
        </span>
        <span>
          <span className="line-clamp-2 font-semibold break-words transition-colors group-hover:text-brand">{vendorName ?? description}</span>
          <Detail entry={entry} />
        </span>
        <span className={`text-right font-bold tabular-nums ${colourOf(entry)}`}>{amountOf(entry)}</span>
      </Link>
    </li>
  );
}

const TILTS = [-2, 1.6, -1.2, 2.2, -1.6, 1];

/** An entry as the piece of paper that it came on, or as a note in blue when somebody typed it. */
export function EntryPaper(props: Props) {
  const { entry, place } = props;
  const { vendorName, description, kind, doubts } = entry;
  const name = vendorName ?? description;
  const tilt = TILTS[place % TILTS.length];
  return (
    <li className="min-w-0">
      <Link href={addressOf(props)} prefetch={false} transitionTypes={DEEPER} className="block">
        <span
          style={{ "--i": place, "--tilt": `${tilt}deg`, "--spin": `${tilt * 7}deg` }}
          className="loose relative grid aspect-[4/5] animate-drop place-items-center overflow-hidden bg-paper shadow-[0_1px_3px_rgb(0_0_0/0.3),0_8px_16px_rgb(0_0_0/0.16)]"
        >
          {kind === null ? (
            <span aria-hidden="true" className="line-clamp-4 px-3 text-center font-pen text-2xl leading-snug break-words text-brand">
              {description}
            </span>
          ) : (
            <BillIcon className="size-10" />
          )}
          <Picture entry={entry} />
        </span>
        <span className="mt-3 block truncate font-semibold">{name}</span>
        <span className={`block font-pen text-xl leading-snug ${colourOf(entry)}`}>{amountOf(entry)}</span>
        {doubts.length > 0 && <Detail entry={entry} />}
      </Link>
    </li>
  );
}

const Picture = ({ entry: { id, picture } }: Pick<Props, "entry">) =>
  picture && (
    // Our own small picture, only for its owner: nothing for next/image to do.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/files/${id}/small`} alt="" loading="lazy" width={320} height={400} className="absolute inset-0 size-full object-cover" />
  );

const colourOf = ({ paid, direction }: ListedEntry) => (!paid ? "text-quiet" : direction === "income" ? "text-income" : "text-expense");

function amountOf({ total, paid, direction }: ListedEntry): string {
  if (total === null) return "ใส่ยอด";
  return `${paid ? (direction === "income" ? "+" : "−") : ""}${formatBaht(total)}`;
}

function Detail({ entry }: { entry: ListedEntry }) {
  const { doubts, paid, direction, category } = entry;
  if (doubts.length > 0) {
    const more = doubts.length > 1 ? ` และอีก ${doubts.length - 1} จุด` : "";
    return (
      <span className="line-clamp-2 font-pen leading-snug text-check">
        {doubtText(doubts[0], entry)}
        {more}
      </span>
    );
  }
  const due = dueText(entry, todayInBangkok());
  if (due) return <span className="line-clamp-2 text-sm font-semibold">{due}</span>;
  return (
    <span className="block truncate text-sm text-quiet">
      {paid ? category : direction === "income" ? "ยังไม่ได้รับเงิน จึงยังไม่นับ" : "ยังไม่จ่าย จึงยังไม่นับ"}
    </span>
  );
}
