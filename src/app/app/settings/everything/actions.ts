"use server";

import { z } from "zod";
import { requireActor } from "@/auth/current";
import { makeTicket } from "@/export/ticket";

export interface PartState {
  /** Where the file is, for five minutes. */
  address?: string;
  problem?: string;
}

export async function preparePart(part: number): Promise<PartState> {
  const { userId } = await requireActor("/app/settings/everything");
  const ticket = await makeTicket(userId, { file: "everything", part: z.int().positive().parse(part) });
  return { address: `/api/export?${new URLSearchParams({ ticket })}` };
}
