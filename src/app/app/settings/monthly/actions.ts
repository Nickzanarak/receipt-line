"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { z } from "zod";
import { TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import type { Values } from "@/app/app/entries/[id]/entry-values";
import { whyNot } from "@/app/app/may-not-add";
import { readMonthly } from "@/app/app/settings/monthly/monthly-values";
import { currentActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import type { Who } from "@/entries/entry";
import { addMonthly, changeMonthly, endMonthly, MOST_MONTHLY, pauseMonthly } from "@/entries/monthly";
import { logError } from "@/lib/log";
import { type IsoDate, todayInBangkok } from "@/lib/thai-date";

export interface MonthlyState {
  /** How often it was sent. The fields are made anew each time. */
  tries: number;
  /** What was typed, after something was wrong. */
  values?: Values;
  fields: Record<string, string>;
  problem?: string;
  login?: true;
  done?: true;
  /** Goes with the form for a new one, so that two taps give one. */
  formId?: string;
}

const Id = z.uuid();
const GONE = "รายการประจำนี้ถูกยกเลิกไปแล้ว กรุณาเปิดหน้านี้ใหม่";

export async function add(last: MonthlyState, data: FormData): Promise<MonthlyState> {
  const { formId = "", ...values } = valuesOf(data);
  const state = await change({ ...last, formId }, values, async (tx, who, today) => {
    if (!Id.safeParse(formId).success) return { problem: "กรุณาเปิดหน้านี้ใหม่" };
    const read = readMonthly(values);
    if (!read.ok) return { fields: read.fields };
    const added = await addMonthly(tx, who, formId, read.change, today);
    return added.ok ? null : { problem: `ตั้งได้ไม่เกิน ${MOST_MONTHLY} รายการ` };
  });
  return state.done ? { ...state, formId: randomUUID() } : state;
}

export async function save(id: string, last: MonthlyState, data: FormData): Promise<MonthlyState> {
  const values = valuesOf(data);
  return change(last, values, async (tx, who, today) => {
    const read = readMonthly(values);
    if (!read.ok) return { fields: read.fields };
    return Id.safeParse(id).success && (await changeMonthly(tx, who, id, read.change, today)) ? null : { problem: GONE };
  });
}

export async function pause(id: string, paused: boolean, last: MonthlyState): Promise<MonthlyState> {
  return change(last, undefined, async (tx, who, today) =>
    Id.safeParse(id).success && (await pauseMonthly(tx, who, id, paused === true, today)) ? null : { problem: GONE },
  );
}

export async function end(id: string, last: MonthlyState): Promise<MonthlyState> {
  return change(last, undefined, async (tx, who) => {
    if (Id.safeParse(id).success) await endMonthly(tx, who, id);
    // Gone is what they wanted.
    return null;
  });
}

type Wrong = { problem: string } | { fields: Record<string, string> };

async function change(
  last: MonthlyState,
  values: Values | undefined,
  run: (tx: Tx, who: Who, today: IsoDate) => Promise<Wrong | null>,
): Promise<MonthlyState> {
  const actor = await currentActor();
  const again = { tries: last.tries + 1, values, fields: {}, formId: last.formId };
  if (!actor) return { ...again, login: true };
  const refused = whyNot(actor, "จึงแก้รายการประจำไม่ได้");
  if (refused) return { ...again, problem: refused };
  try {
    const wrong = await withScope(getDb(), { userId: actor.userId }, (tx) => run(tx, actor, todayInBangkok()));
    if (wrong) return { ...again, ...wrong };
  } catch (error) {
    logError("changing what comes every month failed", error);
    return { ...again, problem: TRY_AGAIN };
  }
  refresh();
  return { tries: again.tries, fields: {}, done: true };
}
