import { and, eq, or } from "drizzle-orm";
import { POLICY_VERSIONS, type PolicyDocument } from "@/accounts/policies";
import { consents } from "@/db/schema";
import type { Tx } from "@/db/scope";

const CURRENT = (Object.entries(POLICY_VERSIONS) as [PolicyDocument, string][]).map(([document, version]) => ({ document, version }));

/** The documents that have a version which this person has not accepted. */
export async function policiesToAccept(tx: Tx, userId: string): Promise<PolicyDocument[]> {
  const accepted = await tx
    .select({ document: consents.document })
    .from(consents)
    .where(
      and(
        eq(consents.userId, userId),
        or(...CURRENT.map(({ document, version }) => and(eq(consents.document, document), eq(consents.version, version)))),
      ),
    );
  return CURRENT.map(({ document }) => document).filter((document) => !accepted.some((row) => row.document === document));
}

/** Notes that this person accepts what is on the site now. What they accepted before stays on record. */
export async function acceptPolicies(tx: Tx, userId: string): Promise<void> {
  await tx
    .insert(consents)
    .values(CURRENT.map((policy) => ({ userId, ...policy })))
    .onConflictDoNothing();
}
