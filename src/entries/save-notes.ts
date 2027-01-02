import { and, countDistinct, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { Direction } from "@/bill/check-bill";
import { aiUsage, transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { NOTE_UNCLEAR } from "@/entries/ai-usage";
import { type Category, OTHER } from "@/entries/categories";
import { type EntryRow, entriesOfMessage, type EntryView, type Who } from "@/entries/entry";
import type { Satang } from "@/lib/money";
import type { IsoDate } from "@/lib/thai-date";

const NOTES_PER_HOUR = 60;

export interface NewNote {
  description: string;
  total: Satang;
  direction: Direction;
  categoryId: string;
  paid: boolean;
  docDate: IsoDate;
  dueDate?: IsoDate;
}

/** Makes one entry of each note. A second time, it gives those from the first time. */
export async function saveNotes(
  tx: Tx,
  { userId, businessId }: Who,
  source: { channel: EntryRow["sourceChannel"]; messageId: string },
  notes: NewNote[],
): Promise<EntryView[]> {
  await tx
    .insert(transactions)
    .values(
      notes.map((note, sourceItem) => ({
        ...note,
        businessId,
        status: "saved" as const,
        sourceChannel: source.channel,
        sourceMessageId: source.messageId,
        sourceItem,
        createdBy: userId,
      })),
    )
    .onConflictDoNothing({
      target: [
        transactions.businessId,
        transactions.sourceChannel,
        transactions.sourceMessageId,
        transactions.sourceItem,
      ],
    });
  return entriesOfMessage(tx, source, { withDeleted: true });
}

/** The category this business used last for the same thing. "อื่นๆ" tells us nothing. */
export async function usualCategory(
  tx: Tx,
  all: Category[],
  businessId: string,
  { description, direction }: Pick<NewNote, "description" | "direction">,
): Promise<Category | null> {
  const [last] = await tx
    .select({ categoryId: transactions.categoryId })
    .from(transactions)
    .where(
      and(
        eq(transactions.businessId, businessId),
        eq(transactions.direction, direction),
        sql`lower(${transactions.description}) = lower(${description})`,
        isNull(transactions.deletedAt),
      ),
    )
    .orderBy(desc(transactions.createdAt))
    .limit(1);
  const category = all.find(({ id }) => id === last?.categoryId);
  return category && category.name !== OTHER ? category : null;
}

/** Whether this person has typed as much into the chat in the last hour as nobody does by hand. */
export async function hasTypedTooMuch(tx: Tx, { userId, businessId }: Who): Promise<boolean> {
  const anHourAgo = sql`now() - interval '1 hour'`;
  const [saved] = await tx
    .select({ messages: countDistinct(transactions.sourceMessageId) })
    .from(transactions)
    .where(
      and(
        eq(transactions.businessId, businessId),
        eq(transactions.createdBy, userId),
        // On the web no AI reads along, so typing there costs nothing.
        ne(transactions.sourceChannel, "web"),
        isNull(transactions.kind),
        isNull(transactions.fileId),
        gt(transactions.createdAt, anHourAgo),
      ),
    );
  const unclear = await tx.$count(
    aiUsage,
    and(
      eq(aiUsage.businessId, businessId),
      eq(aiUsage.outcome, NOTE_UNCLEAR),
      gt(aiUsage.createdAt, anHourAgo),
    ),
  );
  return saved.messages + unclear >= NOTES_PER_HOUR;
}
