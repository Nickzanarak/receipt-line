import { jwtVerify, SignJWT } from "jose";
import type { z } from "zod";
import { isLocal } from "@/lib/env";

/** What we signed it for, so that one kind of cookie cannot be used as another. */
type Purpose = "session" | "line-login" | "local-file" | "download";

function secret(): Uint8Array {
  const value = process.env.SESSION_SECRET;
  if (value && value.length >= 32) return new TextEncoder().encode(value);
  if (!value && isLocal(process.env)) return new TextEncoder().encode("only for this computer".padEnd(32, "."));
  throw new Error("SESSION_SECRET is not set or has fewer than 32 characters");
}

/** Text that anybody can read, but only we can make. */
export async function signed(purpose: Purpose, value: unknown, seconds: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ value })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(purpose)
    .setIssuedAt(now)
    .setExpirationTime(now + seconds)
    .sign(secret());
}

/** What is in it, or null when it is not ours, too old, or for another purpose. */
export async function openSigned<T>(
  purpose: Purpose,
  token: string | undefined,
  schema: z.ZodType<T>,
): Promise<T | null> {
  const key = secret();
  try {
    const { payload } = await jwtVerify(token ?? "", key, { algorithms: ["HS256"], audience: purpose });
    return schema.parse(payload.value);
  } catch {
    return null;
  }
}
