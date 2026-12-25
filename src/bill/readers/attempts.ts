import {
  BillReadError,
  RawBillSchema,
  type RawBill,
  type ReadErrorCode,
  type Usage,
} from "@/bill/types";

/** Room for the answer plus any thinking the model does first. */
export const MAX_OUTPUT_TOKENS = 16_000;

/** Answers that mean: this file or request will never work. */
const REFUSED_REQUEST = [400, 413, 422];

/** One provider answer, reduced to what every provider has in common. */
export interface Reply {
  inputTokens: number;
  outputTokens: number;
  outcome: { text: string } | { failed: ReadErrorCode };
}

/** Both SDKs share these error classes by name but not by identity. */
export interface SdkErrors {
  APIError: new (...args: never[]) => Error & { status?: number };
  APIConnectionTimeoutError: new (...args: never[]) => Error;
}

interface Options {
  model: string;
  timeoutMs: number;
  errors: SdkErrors;
  ask: (timeoutMs: number) => Promise<Reply>;
}

/**
 * Asks once, and once more when the answer does not fit the schema.
 * Both attempts share the time budget, because a customer is waiting.
 */
export async function readWithRetry({ model, timeoutMs, errors, ask }: Options) {
  const startedAt = Date.now();
  const usage: Usage = { model, inputTokens: 0, outputTokens: 0, ms: 0 };
  let timeLeft = timeoutMs;

  for (let attempt = 1; attempt <= 2 && timeLeft > 0; attempt++) {
    let reply: Reply;
    try {
      reply = await ask(timeLeft);
    } catch (error) {
      usage.ms = Date.now() - startedAt;
      if (error instanceof errors.APIConnectionTimeoutError) {
        throw new BillReadError(model, "timeout", usage);
      }
      if (error instanceof errors.APIError) {
        const code = REFUSED_REQUEST.includes(error.status ?? 0) ? "rejected" : "api";
        throw new BillReadError(model, code, usage, describe(error));
      }
      // A dropped connection or a broken answer. The message can quote the bill.
      throw new BillReadError(model, "api", usage, error instanceof Error ? error.name : undefined);
    }

    usage.inputTokens += reply.inputTokens;
    usage.outputTokens += reply.outputTokens;
    usage.ms = Date.now() - startedAt;
    timeLeft = timeoutMs - usage.ms;

    if ("text" in reply.outcome) {
      const raw = parseRawBill(reply.outcome.text);
      if (raw) return { raw, usage };
    } else if (reply.outcome.failed !== "schema") {
      throw new BillReadError(model, reply.outcome.failed, usage);
    }
  }
  throw new BillReadError(model, "schema", usage);
}

/** Models may wrap the JSON in a code fence or markers, so take the outermost braces. */
function parseRawBill(text: string): RawBill | null {
  try {
    const json: unknown = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return RawBillSchema.safeParse(json).data ?? null;
  } catch {
    return null;
  }
}

/** Status and error code only: provider messages can quote the bill. */
function describe(error: Error & { status?: number; code?: unknown; type?: unknown }): string {
  const code = error.code ?? error.type;
  return [error.status ? `HTTP ${error.status}` : "no response", code].filter(Boolean).join(", ");
}
