"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { readNewEntry, type Values } from "@/app/app/entries/[id]/entry-values";
import { whyNot } from "@/app/app/may-not-add";
import { mayAdd } from "@/auth/actor";
import { currentActor, requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { restoreEntry } from "@/entries/change-entry";
import type { EntryView } from "@/entries/entry";
import { saveTyped } from "@/entries/save-typed";
import { logError } from "@/lib/log";

const Id = z.uuid();

export interface TypedFormState {
  /** How often it was sent. The fields are made anew each time. */
  tries: number;
  /** What was typed, after something was wrong. */
  values?: Values;
  fields: Record<string, string>;
  problem?: string;
  /** The login has ended. */
  login?: true;
  /** Goes with the form, so that two taps give one entry. Another one as soon as that is saved. */
  formId: string;
  /** Where to go after it was saved. */
  goTo?: string;
}

/** Not with `redirect`: the page stays alive when it is left, and has to know that the next entry is a new one. */
export async function addTyped(last: TypedFormState, data: FormData): Promise<TypedFormState> {
  const { formId = "", ...values } = valuesOf(data);
  const tries = last.tries + 1;
  const again = { tries, values, fields: {}, formId };
  const actor = await currentActor();
  if (!actor) return { ...again, login: true };
  const refused = whyNot(actor);
  if (refused) return { ...again, problem: refused };
  if (!Id.safeParse(formId).success) return { ...again, problem: "กรุณาเปิดหน้านี้ใหม่" };
  const read = readNewEntry(values);
  if (!read.ok) return { ...again, fields: read.fields };

  let entry: EntryView;
  try {
    entry = await withScope(getDb(), { userId: actor.userId }, (tx) => saveTyped(tx, actor, formId, read.change));
  } catch (error) {
    logError("adding a typed entry failed", error);
    return { ...again, problem: TRY_AGAIN };
  }
  refresh();
  return {
    tries,
    fields: {},
    formId: randomUUID(),
    goTo:
      // Whoever typed something that does not add up should see it now.
      entry.doubts.length > 0 ? `/app/entries/${entry.id}` : `/app/entries?month=${entry.docDate.slice(0, 7)}&added=${entry.id}`,
  };
}

/** Takes the second entry of a bill out of the trash, because it is not the same bill. */
export async function keepBoth(id: string): Promise<boolean> {
  const actor = await requireActor("/app/entries/new");
  if (!mayAdd(actor) || !Id.safeParse(id).success) return false;
  const restored = await withScope(getDb(), { userId: actor.userId }, (tx) => restoreEntry(tx, actor, id));
  return restored.ok;
}
