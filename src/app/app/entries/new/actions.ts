"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { readNewEntry, type Values } from "@/app/app/entries/[id]/entry-values";
import { whyNot } from "@/app/app/may-not-add";
import { mayAdd } from "@/auth/actor";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { restoreEntry } from "@/entries/change-entry";
import type { EntryView } from "@/entries/entry";
import { saveTyped } from "@/entries/save-typed";
import { logError } from "@/lib/log";

const HERE = "/app/entries/new";
const Id = z.uuid();

export interface TypedFormState {
  /** How often it was sent. The fields are made anew each time. */
  tries: number;
  /** What was typed, after something was wrong. */
  values?: Values;
  fields: Record<string, string>;
  problem?: string;
}

/** `formId` is made with the page, so two taps give one entry. */
export async function addTyped(formId: string, last: TypedFormState, data: FormData): Promise<TypedFormState> {
  const actor = await requireActor(HERE);
  const values = valuesOf(data);
  const again = { tries: last.tries + 1, values, fields: {} };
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
  // Whoever typed something that does not add up should see it now.
  if (entry.doubts.length > 0) redirect(`/app/entries/${entry.id}`);
  redirect(`/app/entries?month=${entry.docDate.slice(0, 7)}&added=${entry.id}`);
}

/** Takes the second entry of a bill out of the trash, because it is not the same bill. */
export async function keepBoth(id: string): Promise<boolean> {
  const actor = await requireActor(HERE);
  if (!mayAdd(actor) || !Id.safeParse(id).success) return false;
  const restored = await withScope(getDb(), { userId: actor.userId }, (tx) => restoreEntry(tx, actor, id));
  return restored.ok;
}
