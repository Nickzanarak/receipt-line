import { transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { applyChange, type Change, type Changeable } from "@/entries/apply-change";
import { categoriesOf, pickCategory } from "@/entries/categories";
import { changeEntry } from "@/entries/change-entry";
import { entriesOfMessage, type EntryView, type Who } from "@/entries/entry";

/** An entry as typed into the form. */
export type Typed = Change & Required<Pick<Change, "direction" | "total" | "docDate" | "category" | "description" | "paid">>;

/**
 * Makes an entry of what was typed on the web. A second time, it gives the one
 * from the first time, with what was corrected in the form since: the answer to
 * the first time may have got lost.
 */
export async function saveTyped(
  tx: Tx,
  who: Who,
  formId: string,
  { category, ...typed }: Typed,
): Promise<EntryView> {
  const { userId, businessId } = who;
  const empty: Changeable = {
    status: "incomplete",
    direction: typed.direction,
    kind: null,
    docDate: typed.docDate,
    vendorName: null,
    vendorTaxId: null,
    branch: null,
    description: typed.description,
    docNumber: null,
    subtotal: null,
    discount: null,
    vat: null,
    wht: null,
    total: null,
    currency: "THB",
    paid: typed.paid,
    dueDate: null,
    doubts: [],
  };
  // The same rules as for a correction, so that amounts which do not add up are marked.
  // What is paid has no day until when.
  const entry = applyChange(empty, typed.paid ? { ...typed, dueDate: null } : typed);
  const source = { channel: "web", messageId: formId } as const;
  const { id: categoryId, name } = pickCategory(await categoriesOf(tx, businessId), entry.direction, category);
  const added = await tx
    .insert(transactions)
    .values({
      ...entry,
      businessId,
      categoryId,
      sourceChannel: source.channel,
      sourceMessageId: source.messageId,
      sourceItem: 0,
      createdBy: userId,
    })
    .onConflictDoNothing({
      target: [
        transactions.businessId,
        transactions.sourceChannel,
        transactions.sourceMessageId,
        transactions.sourceItem,
      ],
    })
    .returning({ id: transactions.id });
  const [saved] = await entriesOfMessage(tx, source, { withDeleted: true });
  if (added.length > 0) return saved;
  const changed = await changeEntry(tx, who, saved.id, { ...typed, category: name });
  return changed.ok ? changed.entry : saved;
}
