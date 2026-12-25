import { randomInt } from "node:crypto";
import { invites } from "@/db/schema";
import type { Db } from "@/db/scope";

// Without 0 and O, or 1, I and L, which look alike. Ten of these are about 49
// bits: nobody finds a code by trying.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const HALF = 5;

/** A new code, as we print it. Needs the login of the owner of the database. */
export async function createInvite(db: Db): Promise<string> {
  const half = () => Array.from({ length: HALF }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const code = `${half()}-${half()}`;
  await db.insert(invites).values({ code: normalizeCode(code) });
  return code;
}

/** Capitals, dashes and spaces do not matter when somebody types a code. */
export const normalizeCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
