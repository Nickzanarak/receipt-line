"use server";

import { refresh } from "next/cache";
import { reminderSettingsOf, saveReminderSettings } from "@/accounts/settings";
import { type FormState, TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { currentActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { logError } from "@/lib/log";

/** Only what was sent is changed. */
export async function saveReminders(_: FormState, data: FormData): Promise<FormState> {
  const values = valuesOf(data);
  const actor = await currentActor();
  if (!actor) return { values, fields: {}, login: true };
  try {
    await withScope(getDb(), { userId: actor.userId }, async (tx) => {
      const now = await reminderSettingsOf(tx, actor);
      const chosen = (name: keyof typeof now) => (values[name] === "on" ? true : values[name] === "off" ? false : now[name]);
      await saveReminderSettings(tx, actor, { remindDue: chosen("remindDue"), monthSummary: chosen("monthSummary") });
    });
    refresh();
    return { values, fields: {}, done: true };
  } catch (error) {
    logError("saving the reminders failed", error);
    return { values, fields: {}, problem: TRY_AGAIN };
  }
}
