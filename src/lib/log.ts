/**
 * Notes that something went wrong. Only the kind of error: messages of the
 * database and of others can hold names, tax IDs and what was on a bill.
 */
export function logError(what: string, error: unknown): void {
  // The name and not the class: the build shortens the names of our classes.
  const { name, code, cause } = (error instanceof Error ? error : {}) as {
    name?: string;
    code?: unknown;
    cause?: { code?: unknown };
  };
  const detail = [code, cause?.code].find((value) => typeof value === "string") ?? "";
  console.error(what, name ?? typeof error, detail);
}
