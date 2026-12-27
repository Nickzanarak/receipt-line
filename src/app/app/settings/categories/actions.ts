"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { whyNot } from "@/app/app/may-not-add";
import { requireActor } from "@/auth/current";
import type { Direction } from "@/bill/check-bill";
import { getDb } from "@/db/client";
import { type Tx, withScope } from "@/db/scope";
import {
  addCategory,
  type CategoryProblem,
  type CategoryResult,
  MOST_CATEGORIES,
  MOST_LETTERS,
  removeCategory,
  renameCategory,
} from "@/entries/edit-categories";
import type { Who } from "@/entries/entry";
import { logError } from "@/lib/log";

export interface CategoryState {
  /** How often it was sent. The field is made anew each time. */
  tries: number;
  /** What was typed, after something was wrong. */
  name?: string;
  problem?: string;
  done?: true;
}

const PROBLEMS: Record<CategoryProblem, string> = {
  name_missing: "ใส่ชื่อหมวด",
  name_too_long: `ชื่อยาวเกิน ${MOST_LETTERS} ตัวอักษร`,
  name_taken: "มีหมวดชื่อนี้แล้ว",
  too_many: `มีได้ไม่เกิน ${MOST_CATEGORIES} หมวด`,
  fixed: "หมวดนี้แก้หรือลบไม่ได้",
  not_found: "ไม่พบหมวดนี้แล้ว",
};
const Id = z.uuid();
const Side = z.enum(["expense", "income"]);

export async function add(direction: Direction, last: CategoryState, data: FormData): Promise<CategoryState> {
  const name = nameIn(data);
  return change(last, name, async (tx, who) =>
    Side.safeParse(direction).success ? addCategory(tx, who, { direction, name }) : NOT_FOUND,
  );
}

export async function rename(id: string, last: CategoryState, data: FormData): Promise<CategoryState> {
  const name = nameIn(data);
  return change(last, name, async (tx, who) =>
    Id.safeParse(id).success ? renameCategory(tx, who, id, name) : NOT_FOUND,
  );
}

export async function remove(id: string, last: CategoryState): Promise<CategoryState> {
  return change(last, undefined, async (tx, who) =>
    Id.safeParse(id).success ? removeCategory(tx, who, id) : NOT_FOUND,
  );
}

const NOT_FOUND: CategoryResult = { ok: false, why: "not_found" };
const nameIn = (data: FormData) => {
  const name = data.get("name");
  return typeof name === "string" ? name : "";
};

async function change(
  last: CategoryState,
  name: string | undefined,
  run: (tx: Tx, who: Who) => Promise<CategoryResult>,
): Promise<CategoryState> {
  const actor = await requireActor("/app/settings/categories");
  const tries = last.tries + 1;
  const refused = whyNot(actor, "จึงแก้หมวดไม่ได้");
  if (refused) return { tries, name, problem: refused };
  try {
    const result = await withScope(getDb(), { userId: actor.userId }, (tx) => run(tx, actor));
    if (!result.ok) return { tries, name, problem: PROBLEMS[result.why] };
    refresh();
    return { tries, done: true };
  } catch (error) {
    logError("changing a category failed", error);
    return { tries, name, problem: "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
}
