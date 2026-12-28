import { sql } from "drizzle-orm";
import { rowsOf, type Tx } from "@/db/scope";

/** Whether the AI has cost as much today, for all customers together, as the owner of the service allows. */
export async function isBudgetUsed(tx: Tx): Promise<boolean> {
  const [{ used }] = rowsOf<{ used: boolean }>(await tx.execute(sql`select private.is_ai_budget_used() as used`));
  return used;
}
