import { notFound } from "next/navigation";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import { formatThaiDate, todayInBangkok } from "@/lib/thai-date";
import { isServiceOwner } from "@/service/owner";

/** Reads something for a page of the owner. For everybody else there is no such page. */
export async function forOwner<T>(path: string, read: (tx: Tx) => Promise<T>): Promise<T> {
  const { userId } = await requireActor(path);
  const found = await withScope(getDb(), { userId }, async (tx) =>
    (await isServiceOwner(tx)) ? { result: await read(tx) } : null,
  );
  return found ? found.result : notFound();
}

/** The cost of one bill is far below a cent. */
export const inDollars = (usd: number) =>
  usd > 0 && usd < 0.01 ? "ไม่ถึง $0.01" : `$${usd.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const dayOf = (moment: Date) => formatThaiDate(todayInBangkok(moment));
export const timeOf = (moment: Date) =>
  `${dayOf(moment)} ${moment.toLocaleTimeString("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })} น.`;
