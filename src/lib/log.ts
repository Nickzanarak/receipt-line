/**
 * Notes that something went wrong. Only the kind of error: messages of the
 * database and of others can hold names, tax IDs and what was on a bill.
 */
export function logError(what: string, error: unknown): void {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const kind = error instanceof Error ? error.constructor.name : typeof error;
  console.error(what, kind, typeof cause?.code === "string" ? cause.code : "");
}
