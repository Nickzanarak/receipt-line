import { createHash, timingSafeEqual } from "node:crypto";

/** Whether the timer of Vercel is calling, which knows our secret. */
export function isTimer(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && isSame(request.headers.get("authorization") ?? "", `Bearer ${secret}`);
}

function isSame(a: string, b: string): boolean {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}
