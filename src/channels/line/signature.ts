import { createHmac, timingSafeEqual } from "node:crypto";

/** Whether LINE sent this. `body` must be the text exactly as it arrived. */
export function isSignedByLine(body: string, signature: string | null, secret: string): boolean {
  const expected = Buffer.from(createHmac("sha256", secret).update(body).digest("base64"));
  const given = Buffer.from(signature ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
