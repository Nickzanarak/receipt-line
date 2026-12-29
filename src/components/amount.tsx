import { formatBaht, type Satang } from "@/lib/money";

/** An amount whose digits roll into place, and again those that change. */
export function Amount({ value, sign = "" }: { value: Satang; sign?: string }) {
  const text = sign + formatBaht(value).replace("-", "−");
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="tabular-nums select-none">
        {[...text].map((letter, i) => {
          // Counted from the right, so that 900 and 1,900 share their end.
          const place = text.length - i;
          return (
            <span key={`${place} ${letter}`} style={{ "--i": place }} className="inline-block animate-roll">
              {letter}
            </span>
          );
        })}
      </span>
    </>
  );
}
