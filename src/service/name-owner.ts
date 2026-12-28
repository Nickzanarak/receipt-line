import { and, eq } from "drizzle-orm";
import { businesses, memberships, serviceOwners, userIdentities } from "@/db/schema";
import type { Db } from "@/db/scope";

/**
 * Makes one person the owner of the service, instead of whoever was before.
 * Returns the name of their business. Needs the login of the owner of the database.
 */
export async function nameOwner(db: Db, lineUserId?: string): Promise<string> {
  const found = await db
    .select({ externalId: userIdentities.externalId, business: businesses.name })
    .from(userIdentities)
    .innerJoin(memberships, eq(memberships.userId, userIdentities.userId))
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(userIdentities.channel, "line"), lineUserId ? eq(userIdentities.externalId, lineUserId) : undefined))
    .limit(2);
  if (found.length === 0) throw new Error("คนนี้ยังไม่ได้สมัครใช้งานด้วย LINE สมัครก่อน แล้วสั่งใหม่");
  if (found.length > 1) {
    throw new Error("มีคนสมัครแล้วหลายคน บอกด้วยว่าเป็นใคร โดยใส่ LINE user ID ต่อท้ายคำสั่ง (ดูได้ใน LINE Developers Console หัวข้อ Your user ID)");
  }
  const [{ externalId, business }] = found;
  await db.transaction(async (tx) => {
    await tx.delete(serviceOwners);
    await tx.insert(serviceOwners).values({ channel: "line", externalId });
  });
  return business;
}
