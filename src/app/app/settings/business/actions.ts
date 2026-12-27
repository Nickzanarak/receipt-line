"use server";

import { refresh } from "next/cache";
import { saveSettings, settingsOf } from "@/accounts/settings";
import { type FormState, TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { logError } from "@/lib/log";

export async function save(_: FormState, data: FormData): Promise<FormState> {
  const actor = await requireActor("/app/settings/business");
  const values = valuesOf(data);
  try {
    const { result, saved } = await withScope(getDb(), { userId: actor.userId }, async (tx) => ({
      result: await saveSettings(tx, actor, values),
      saved: await settingsOf(tx, actor),
    }));
    if (!result.ok) return { values, fields: result.fields };
    // The name stands in the frame of every page.
    refresh();
    return { values: saved, fields: {}, done: true };
  } catch (error) {
    logError("saving the settings failed", error);
    return { values, fields: {}, problem: TRY_AGAIN };
  }
}
