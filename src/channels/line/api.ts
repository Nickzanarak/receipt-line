import { z } from "zod";
import type { LineBot } from "@/channels/line/settings";

const TIMEOUT_MS = 10_000;
/** A new token is asked for this long before the old one runs out. */
const TOKEN_MARGIN_MS = 60_000;

/** LINE said no, or did not answer. Never holds what LINE wrote: it can repeat a message. */
export class LineError extends Error {
  override name = "LineError";
  readonly code: string;
  constructor(
    path: string,
    readonly status: number,
    /** What LINE answered. Not for logs. */
    readonly answer: unknown,
  ) {
    super(`LINE refused ${path}`);
    this.code = `status ${status}`;
    // Printing the error must not show it either.
    Object.defineProperty(this, "answer", { enumerable: false });
  }
}

/** Calls to the Messaging API, logged in as our Official Account. */
export function createLineApi(bot: LineBot, fetcher: typeof fetch = fetch) {
  let token: { value: Promise<string>; until: number } | null = null;

  async function issueToken(): Promise<string> {
    const response = await fetcher(new URL("/oauth2/v3/token", bot.apiUrl), {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: bot.channelId,
        client_secret: bot.channelSecret,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new LineError("the login", response.status, null);
    const { access_token, expires_in } = z
      .object({ access_token: z.string(), expires_in: z.number() })
      .parse(await response.json());
    if (token) token.until = Date.now() + expires_in * 1000 - TOKEN_MARGIN_MS;
    return access_token;
  }

  function currentToken(): Promise<string> {
    if (!token || token.until < Date.now()) {
      const value = issueToken();
      const mine = { value, until: Infinity };
      token = mine;
      value.catch(() => {
        if (token === mine) token = null;
      });
    }
    return token.value;
  }

  /** The answer of LINE, whatever its status is. */
  async function request(address: string, path: string, init: RequestInit = {}, timeoutMs = TIMEOUT_MS) {
    const response = await fetcher(new URL(path, address), {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${await currentToken()}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401) token = null;
    return response;
  }

  return {
    /** Asks for JSON. Throws LineError unless it went well. */
    async call(method: string, path: string, input?: unknown, headers: Record<string, string> = {}) {
      const response = await request(bot.apiUrl, path, {
        method,
        ...(input === undefined ? {} : { body: JSON.stringify(input) }),
        headers: { "content-type": "application/json", ...headers },
      });
      const answer: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new LineError(path, response.status, answer);
      return answer;
    },
    /** Large contents have another address. */
    data: (path: string, init?: RequestInit) => request(bot.dataUrl, path, init, 30_000),
  };
}
export type LineApi = ReturnType<typeof createLineApi>;
