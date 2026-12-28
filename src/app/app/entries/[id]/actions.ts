"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { readBefore } from "@/app/(auth)/read-before";
import { formValues, mergeForm, readEntryForm, type Values } from "@/app/app/entries/[id]/entry-values";
import { filterLink, readBack } from "@/app/app/entries/filters";
import { currentActor, requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import { restoreEntry, trashEntry } from "@/entries/change-entry";
import { editEntry } from "@/entries/edit-entry";
import { getFullEntry, type Who } from "@/entries/entry";
import { logError } from "@/lib/log";
import { todayInBangkok } from "@/lib/thai-date";

export interface EntryFormState {
  /** How often it was sent. The fields are made anew each time. */
  tries: number;
  /** What the form shows instead of the entry, after something was wrong. */
  values?: Values;
  /** What the entry said when these values were typed. */
  before?: Values;
  /** When the entry had last changed then. */
  seen?: number;
  fields: Record<string, string>;
  problem?: string;
  /** The login has ended. */
  login?: true;
  done?: "saved" | "confirmed";
}

const Id = z.uuid();

export async function saveEntry(id: string, last: EntryFormState, data: FormData): Promise<EntryFormState> {
  const { before: beforeText, seen: seenText, intent, ...values } = valuesOf(data);
  const tries = last.tries + 1;
  const before = readBefore(beforeText);
  const seen = Number(seenText) || 0;
  const again = { tries, values, before, seen, fields: {} };

  const actor = await currentActor();
  if (!actor) return { ...again, login: true };
  const read = readEntryForm(values, before);
  if (!read.ok) return { ...again, fields: read.fields };
  const confirm = intent === "confirm";
  try {
    const { result, now } = await asPerson(actor, async (tx) => ({
      result: Id.safeParse(id).success
        ? await editEntry(tx, actor, id, read.change, { seen: new Date(seen), confirm })
        : ({ ok: false, why: "not_found" } as const),
      now: Id.safeParse(id).success ? await getFullEntry(tx, id) : null,
    }));
    if (result.ok) {
      refresh();
      const isConfirmed = confirm && result.entry.doubts.length === 0;
      return { tries, fields: {}, done: isConfirmed ? "confirmed" : "saved" };
    }
    if (result.why === "no_such_category") {
      // The page then has the categories as they are now.
      refresh();
      return { ...again, fields: { category: "หมวดนี้ถูกแก้หรือลบไปแล้ว กรุณาเลือกใหม่" } };
    }
    if (result.why === "not_found" || !now) return { ...again, problem: "ไม่พบรายการนี้แล้ว" };
    refresh();
    const nowValues = formValues(now);
    return {
      tries,
      ...mergeForm(values, before, nowValues),
      before: nowValues,
      seen: now.updatedAt.getTime(),
      problem: "รายการนี้เพิ่งถูกแก้จากที่อื่น ช่องที่คุณไม่ได้แตะเป็นค่าล่าสุดแล้ว ดูอีกครั้งแล้วกดบันทึก",
    };
  } catch (error) {
    logError("saving an entry failed", error);
    return { ...again, problem: TRY_AGAIN };
  }
}

/** Moves it to the trash and goes back to the list, which offers to undo that. */
export async function trashFromForm(id: string, back: string): Promise<void> {
  const actor = await requireActor(`/app/entries/${id}`);
  const list = listAt(back);
  const isGone = Id.safeParse(id).success && (await asPerson(actor, (tx) => trashEntry(tx, actor, id))).ok;
  redirect(isGone ? `${list}&deleted=${id}` : list);
}

export async function restoreFromList(id: string, back: string): Promise<void> {
  await restore(id);
  redirect(listAt(back));
}

export async function restoreHere(id: string): Promise<void> {
  await restore(id);
  refresh();
}

async function restore(id: string) {
  const actor = await requireActor(`/app/entries/${id}`);
  if (Id.safeParse(id).success) await asPerson(actor, (tx) => restoreEntry(tx, actor, id));
}

const listAt = (back: string) => filterLink(readBack(back, todayInBangkok()), {});
const asPerson = <T>({ userId }: Who, run: (tx: Tx) => Promise<T>) => withScope(getDb(), { userId }, run);
