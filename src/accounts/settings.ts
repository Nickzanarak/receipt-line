import { eq } from "drizzle-orm";
import { z } from "zod";
import { BUSINESS_FIELDS, type RawForm, wrongFields } from "@/accounts/fields";
import { auditLog, businesses, users } from "@/db/schema";
import type { Tx } from "@/db/scope";
import type { Who } from "@/entries/entry";

const SettingsForm = z.object(BUSINESS_FIELDS);
/** As the form shows them. */
export type Settings = Record<keyof typeof BUSINESS_FIELDS, string>;

export async function settingsOf(tx: Tx, { userId, businessId }: Who): Promise<Settings> {
  const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
  const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId));
  const { name: businessName, type, vatRegistered, taxId } = business;
  return { name: user.name, businessName, businessType: type ?? "", vat: vatRegistered ? "yes" : "no", taxId: taxId ?? "" };
}

/** Whether we may write first. */
export interface ReminderSettings {
  remindDue: boolean;
  monthSummary: boolean;
}

export async function reminderSettingsOf(tx: Tx, { businessId }: Who): Promise<ReminderSettings> {
  const { remindDue, monthSummary } = businesses;
  const [settings] = await tx.select({ remindDue, monthSummary }).from(businesses).where(eq(businesses.id, businessId));
  return settings;
}

export async function saveReminderSettings(tx: Tx, { userId, businessId }: Who, { remindDue, monthSummary }: ReminderSettings): Promise<void> {
  const before = await reminderSettingsOf(tx, { userId, businessId });
  const after = { remindDue, monthSummary };
  const changed = (["remindDue", "monthSummary"] as const).filter((name) => after[name] !== before[name]);
  if (changed.length === 0) return;
  await tx.update(businesses).set(after).where(eq(businesses.id, businessId));
  const changes = Object.fromEntries(changed.map((name) => [name, { from: before[name], to: after[name] }]));
  await tx.insert(auditLog).values({ businessId, userId, action: "change_settings", changes });
}

export async function saveSettings(
  tx: Tx,
  who: Who,
  raw: RawForm,
): Promise<{ ok: true } | { ok: false; fields: Record<string, string> }> {
  const form = SettingsForm.safeParse(raw);
  if (!form.success) return { ok: false, fields: wrongFields(form.error) };
  const { name, businessName, businessType, vat, taxId } = form.data;
  const { userId, businessId } = who;

  const before = await settingsOf(tx, who);
  await tx.update(users).set({ name }).where(eq(users.id, userId));
  await tx
    .update(businesses)
    .set({ name: businessName, type: businessType, vatRegistered: vat, taxId })
    .where(eq(businesses.id, businessId));
  const after = await settingsOf(tx, who);

  const changed = (Object.keys(after) as (keyof Settings)[]).filter((field) => after[field] !== before[field]);
  if (changed.length > 0) {
    const changes = Object.fromEntries(changed.map((field) => [field, { from: before[field], to: after[field] }]));
    await tx.insert(auditLog).values({ businessId, userId, action: "change_settings", changes });
  }
  return { ok: true };
}
