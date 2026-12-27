"use server";

import { TRY_AGAIN, valuesOf } from "@/app/(auth)/form-state";
import { requireActor } from "@/auth/current";
import { getDb } from "@/db/client";
import { withScope } from "@/db/scope";
import { countBetween, type DateRange } from "@/entries/entry";
import { MOST_ENTRIES, RANGES } from "@/export/range";
import { makeTicket } from "@/export/ticket";
import { logError } from "@/lib/log";
import { calendarDate, todayInBangkok } from "@/lib/thai-date";

export interface DownloadState {
  /** How often it was sent. The fields are made anew each time. */
  tries: number;
  /** What was chosen. */
  values?: Record<string, string>;
  fields: { from?: string; to?: string };
  problem?: string;
  /** Where the file is, for five minutes. */
  ready?: { address: string; count: number };
}

export async function prepareDownload(last: DownloadState, data: FormData): Promise<DownloadState> {
  const { userId, businessId } = await requireActor("/app/entries/download");
  const values = valuesOf(data);
  const state = { tries: last.tries + 1, values, fields: {} };
  const read = readRange(values);
  if (!("from" in read)) return { ...state, ...read };
  try {
    const count = await withScope(getDb(), { userId }, (tx) => countBetween(tx, businessId, read));
    if (count === 0) return { ...state, problem: "ช่วงที่เลือกไม่มีรายการ" };
    if (count > MOST_ENTRIES) {
      const [found, most] = [count, MOST_ENTRIES].map((number) => number.toLocaleString("en"));
      return { ...state, problem: `ช่วงนี้มี ${found} รายการ โหลดได้ครั้งละไม่เกิน ${most} รายการ กรุณาเลือกช่วงที่สั้นลง` };
    }
    const ticket = await makeTicket(userId, { file: "excel", ...read });
    return { ...state, ready: { address: `/api/export?${new URLSearchParams({ ticket })}`, count } };
  } catch (error) {
    logError("preparing a download failed", error);
    return { ...state, problem: TRY_AGAIN };
  }
}

function readRange(values: Record<string, string>): DateRange | Pick<DownloadState, "fields" | "problem"> {
  const { range } = values;
  if (range !== "dates") {
    const chosen = Object.entries(RANGES).find(([name]) => name === range);
    return chosen ? chosen[1](todayInBangkok()) : { fields: {}, problem: "กรุณาเลือกช่วงเวลา" };
  }
  const [from, to] = ["from", "to"].map((end) =>
    calendarDate(Number(values[`${end}Year`]), Number(values[`${end}Month`]), Number(values[`${end}Day`])),
  );
  const missing = "ไม่มีวันที่นี้ในปฏิทิน";
  if (!from || !to) return { fields: { ...(from ? {} : { from: missing }), ...(to ? {} : { to: missing }) } };
  return from <= to ? { from, to } : { fields: { to: "ต้องไม่ก่อนวันเริ่ม" } };
}
