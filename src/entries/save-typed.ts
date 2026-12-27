import { transactions } from "@/db/schema";
import type { Tx } from "@/db/scope";
import { applyChange, type Change, type Changeable } from "@/entries/apply-change";
import { categoriesOf, pickCategory } from "@/entries/categories";
import { entriesOfMessage, type EntryView, type Who } from "@/entries/entry";

/** An entry as typed into the form. */
export type Typed = Change & Required<Pick<Change, "direction" | "total" | "docDate" | "category" | "description" | "paid">>;

/** Makes an entry of what was typed on the web. A second time, it gives the one from the first time. */
export async function saveTyped(
  tx: Tx,
  { userId, businessId }: Who,
  formId: string,
  { category, ...typed }: Typed,
): Promise<EntryView> {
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
    doubts: [],
  };
  // The same rules as for a correction, so that amounts which do not add up are marked.
  const entry = applyChange(empty, typed);
  const source = { channel: "web", messageId: formId } as const;
  const { id: categoryId } = pickCategory(await categoriesOf(tx, businessId), entry.direction, category);
  await tx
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
    });
  const [saved] = await entriesOfMessage(tx, source, { withDeleted: true });
  return saved;
}
