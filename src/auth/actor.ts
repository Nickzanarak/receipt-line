import { eq } from "drizzle-orm";
import type { Identity, Session } from "@/auth/session";
import { businesses, memberships, userIdentities, users } from "@/db/schema";
import { type Db, withScope } from "@/db/scope";
import { type IsoDate, todayInBangkok } from "@/lib/thai-date";

/** The person who is using the site, checked with the database just now. */
export interface Actor {
  userId: string;
  businessId: string;
  businessName: string;
  /** May look and download, but not add. The database refuses it too. */
  suspended: boolean;
  /** The day on which everything will be deleted, after the owner has closed the account. Nothing can be added either. */
  closesOn: IsoDate | null;
}

export const mayAdd = ({ suspended, closesOn }: Actor): boolean => !suspended && !closesOn;

export function findActor(db: Db, userId: string): Promise<Actor | null> {
  return withScope(db, { userId }, async (tx) => {
    const [row] = await tx
      .select({
        businessId: businesses.id,
        businessName: businesses.name,
        business: businesses.status,
        user: users.status,
        deleteAfter: businesses.deleteAfter,
      })
      .from(memberships)
      .innerJoin(businesses, eq(businesses.id, memberships.businessId))
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.userId, userId));
    if (!row) return null;
    const { businessId, businessName, deleteAfter } = row;
    const suspended = row.business !== "active" || row.user !== "active";
    return { userId, businessId, businessName, suspended, closesOn: deleteAfter && todayInBangkok(deleteAfter) };
  });
}

/** The person behind an ID that a chat app has confirmed, or null before they sign up. */
export async function actorOf(
  db: Db,
  identity: Pick<Identity, "channel" | "externalId">,
): Promise<Actor | null> {
  const [known] = await withScope(db, { identity }, (tx) =>
    tx.select({ userId: userIdentities.userId }).from(userIdentities),
  );
  return known ? findActor(db, known.userId) : null;
}

/** Who somebody is to us, now that their chat app has told who they are. */
export async function sessionFor(db: Db, identity: Identity): Promise<Session> {
  const actor = await actorOf(db, identity);
  return actor ? { userId: actor.userId } : { identity };
}
