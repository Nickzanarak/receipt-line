import type { ComponentProps } from "react";

/** The bills in public/bills. All are invented, shops and tax numbers too. */
const BILLS = {
  electrician: { width: 724, height: 702 },
  hardware: { width: 463, height: 621 },
  mhuay: { width: 728, height: 712 },
  minimart: { width: 458, height: 734 },
  "pajaew-eggs": { width: 731, height: 757 },
  pajaew: { width: 758, height: 763 },
  restaurant: { width: 493, height: 719 },
  stationery: { width: 464, height: 733 },
  supplies: { width: 879, height: 1121 },
  transport: { width: 873, height: 1122 },
};
export type BillName = keyof typeof BILLS;
export const sizeOf = (bill: BillName) => BILLS[bill];

/** One of them, cut out. */
export const Paper = ({ of, alt, className = "", ...rest }: { of: BillName; alt: string } & Omit<ComponentProps<"img">, "src">) => (
  // Already as small as they can be: nothing for next/image to do.
  // eslint-disable-next-line @next/next/no-img-element
  <img src={`/bills/${of}.webp`} alt={alt} {...BILLS[of]} draggable={false} className={`shade h-auto ${className}`} {...rest} />
);
