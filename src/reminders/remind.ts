import { and, asc, eq, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { reminderCard } from "@/chat/actions";
import { dueList, monthClosed } from "@/chat/texts";
import type { Answer } from "@/chat/types";
import { type ChatChannel, remember } from "@/chat/work";
import { businesses, categories, transactions } from "@/db/schema";
import { type Db, rowsOf, type Tx, withScope } from "@/db/scope";
import { toView } from "@/entries/entry";
import { DAYS_AHEAD, makeMonthly } from "@/entries/monthly";
import { dueText } from "@/entries/words";
import { logError } from "@/lib/log";
import { stableId } from "@/lib/stable-id";
import { addDays, addMonths, type IsoDate, todayInBangkok } from "@/lib/thai-date";
import { closeOfMonth } from "@/reminders/month-close";

interface Deps {
  db: Db;
  channel: ChatChannel;
  webLink: (path: string) => string;
}

const APP = "line";
/** More than these come as one list. With the month that makes four, and LINE takes five. */
const MOST_CARDS = 3;
const AT_ONCE = 5;
/** Must not be later than what `private.reminders_due` asks for. */
const LAST_DAY_TO_CLOSE = 5;

/**
 * Once a day: makes entries of what comes every month, then tells each customer
 * what has to be paid and how the last month was. All of it in one push, which
 * LINE counts as one message. What could not be sent waits for the next day.
 */
export async function remind({ db, channel, webLink }: Deps, now = new Date()) {
  const today = todayInBangkok(now);
  const counts = { made: 0, told: 0, failed: 0 };

  const forTimer = <T>(query: ReturnType<typeof sql>) =>
    withScope(db, { queue: true }, async (tx) => rowsOf<T>(await tx.execute(query)));
  const withMonthly = await forTimer<{ business_id: string }>(
    sql`select business_id from private.monthly_entries_due(${addDays(today, DAYS_AHEAD)}::date)`,
  );
  await forEach(withMonthly, async ({ business_id: businessId }) => {
    const made = await withScope(db, { businessId }, (tx) => makeMonthly(tx, businessId, today));
    counts.made += made.length;
  });

  const toTell = await forTimer<{ business_id: string; external_id: string }>(
    sql`select business_id, external_id from private.reminders_due(${today}::date, ${APP})`,
  );
  await forEach(toTell, async ({ business_id: businessId, external_id: sender }) => {
    const news = await withScope(db, { businessId }, (tx) => newsFor(tx, businessId, today, webLink));
    if (news.answers.length === 0) return;
    // The same news of a day under the same key: LINE drops what it has sent, should noting that down have failed.
    const key = stableId("remind", today, sender, ...news.due.map(({ id, dueDate }) => `${id} ${dueDate}`), news.month ?? "");
    const delivery = await channel.deliver({ sender, replyToken: null }, news.answers, key);
    if (delivery === "quota_used_up") return;
    await withScope(db, { businessId }, (tx) => noteAsTold(tx, businessId, news));
    counts.told++;
    await remember(db, APP, businessId, delivery.sent);
  });
  return counts;

  /** One that fails keeps nobody else from theirs. */
  async function forEach<T>(all: T[], run: (one: T) => Promise<void>) {
    const waiting = [...all];
    const lane = async () => {
      for (let one = waiting.shift(); one !== undefined; one = waiting.shift()) {
        try {
          await run(one);
        } catch (error) {
          counts.failed++;
          logError("could not remind a customer", error);
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, lane));
  }
}

/** 1 before the day is over, 2 after. */
interface Told {
  id: string;
  dueDate: IsoDate;
  level: 1 | 2;
}
interface News {
  answers: Answer[];
  due: Told[];
  /** The month they are told about, "2026-12". */
  month: string | null;
}

async function newsFor(tx: Tx, businessId: string, today: IsoDate, webLink: Deps["webLink"]): Promise<News> {
  const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId));
  const settings = webLink("/app/settings/reminders");
  const answers: Answer[] = [];

  const lastMonth = addMonths(today.slice(0, 7), -1);
  const isTime = Number(today.slice(8)) <= LAST_DAY_TO_CLOSE && business.summarizedMonth !== lastMonth;
  const close = business.monthSummary && isTime ? await closeOfMonth(tx, businessId, lastMonth) : null;
  if (close) answers.push(monthClosed(close, webLink(`/app?month=${lastMonth}`), settings));

  const rows = business.remindDue ? await dueEntries(tx, businessId, today) : [];
  const views = rows.map(toView);
  if (views.length > MOST_CARDS) answers.push(dueList(views, today, webLink("/app/entries?month=all&status=unpaid"), settings));
  else answers.push(...views.map((view) => reminderCard(view, dueText(view, today)!, settings)));

  return {
    answers,
    due: rows.map(({ entry }) => ({ id: entry.id, dueDate: entry.dueDate!, level: entry.dueDate! < today ? 2 : 1 })),
    month: close && lastMonth,
  };
}

/** The same that `private.reminders_due` looks for. */
const dueEntries = (tx: Tx, businessId: string, today: IsoDate) =>
  tx
    .select({ entry: transactions, category: categories.name })
    .from(transactions)
    .innerJoin(categories, eq(categories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.businessId, businessId),
        eq(transactions.paid, false),
        isNull(transactions.deletedAt),
        isNotNull(transactions.dueDate),
        lte(transactions.dueDate, addDays(today, 1)),
        sql`${transactions.reminded} < case when ${transactions.dueDate} < ${today}::date then 2 else 1 end`,
      ),
    )
    .orderBy(asc(transactions.dueDate), asc(transactions.createdAt), asc(transactions.id));

async function noteAsTold(tx: Tx, businessId: string, { due, month }: News): Promise<void> {
  for (const [dueDate, told] of Map.groupBy(due, (one) => one.dueDate)) {
    await tx
      .update(transactions)
      // For whoever has the entry open in a form, nothing has changed.
      .set({ reminded: told[0].level, updatedAt: sql`${transactions.updatedAt}` })
      .where(
        and(
          eq(transactions.businessId, businessId),
          inArray(transactions.id, told.map(({ id }) => id)),
          // Another day was set since: that one has not been told.
          eq(transactions.dueDate, dueDate),
        ),
      );
  }
  if (month) await tx.update(businesses).set({ summarizedMonth: month }).where(eq(businesses.id, businessId));
}
