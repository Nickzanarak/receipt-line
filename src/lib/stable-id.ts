import { createHash } from "node:crypto";

/** A UUID that is always the same for the same words, so that a repeated step finds its first try. */
export function stableId(...words: string[]): string {
  const hex = createHash("sha256").update(JSON.stringify(words)).digest("hex");
  // Version 8 and the usual variant: "made in a way of our own".
  const parts = [hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`];
  return [...parts, hex.slice(20, 32)].join("-");
}
