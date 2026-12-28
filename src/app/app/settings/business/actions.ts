"use server";

import { refresh } from "next/cache";
import { saveSettings, settingsOf } from "@/accounts/settings";
import { type FormState, TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { readBefore } from "@/app/(auth)/read-before";
import { currentActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { logError } from "@/lib/log";

export async function save(_: FormState, data: FormData): Promise<FormState> {
  const { before, ...values } = valuesOf(data);
  const actor = await currentActor();
  if (!actor) return { values, fields: {}, login: true };
  try {
    const { result, saved } = await withScope(getDb(), { userId: actor.userId }, async (tx) => {
      const now: Record<string, string> = await settingsOf(tx, actor);
      const opened = readBefore(before);
      // A field that says what it said when the page was opened may have been changed on another one since.
      const wanted = Object.entries(values).map(([name, value]) => [name, opened[name] === value ? (now[name] ?? value) : value]);
      return { result: await saveSettings(tx, actor, Object.fromEntries(wanted)), saved: await settingsOf(tx, actor) };
    });
    if (!result.ok) return { values, fields: result.fields };
    // The name stands in the frame of every page.
    refresh();
    return { values: saved, fields: {}, done: true };
  } catch (error) {
    logError("saving the settings failed", error);
    return { values, fields: {}, problem: TRY_AGAIN };
  }
}
