import { sql } from "drizzle-orm";
import { budgetAlert } from "@/chat/texts";
import type { ChatChannel } from "@/chat/work";
import { type Db, rowsOf, withScope } from "@/db/scope";
import { logError } from "@/lib/log";
import { stableId } from "@/lib/stable-id";

interface Due {
  day: string;
  level: 80 | 100;
  spent: number;
  budget: number;
  external_id: string;
}

/**
 * Tells the owner of the service when the AI has cost 80% or all of what it may
 * cost today. Once each: LINE drops what comes again under the same key. Never
 * throws, as it follows work that is done.
 */
export async function alertOwner({ db, channel }: { db: Db; channel: Pick<ChatChannel, "deliver"> }): Promise<void> {
  try {
    const due = await withScope(db, { queue: true }, async (tx) =>
      rowsOf<Due>(
        await tx.execute(sql`select day::text, level, spent, budget, external_id from private.ai_alerts_due()`),
      ),
    );
    for (const { day, level, spent, budget, external_id: sender } of due) {
      const key = stableId("budget", day, String(level), String(budget), sender);
      const delivery = await channel.deliver({ sender, replyToken: null }, [budgetAlert(level, spent, budget)], key);
      if (delivery === "quota_used_up") continue;
      await withScope(db, { queue: true }, (tx) =>
        tx.execute(sql`select private.ai_alert_sent(${day}::date, ${level}::int, ${budget}::float8)`),
      );
    }
  } catch (error) {
    logError("could not tell the owner about the budget", error);
  }
}
