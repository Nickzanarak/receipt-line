import { z } from "zod";
import type { Identity } from "@/auth/session";
import { type Env, isLocal } from "@/lib/env";

/** Where `npm run line:dev` answers in LINE's place. */
const STAND_IN_URL = "http://127.0.0.1:54330";
const TIMEOUT_MS = 10_000;

/** LINE says no: the token or code is wrong, too old, or not meant for us. */
export class LineRefused extends Error {
  override name = "LineRefused";
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export interface LineLogin {
  channelId: string;
  channelSecret: string;
  authorizeUrl: string;
  apiUrl: string;
}

export function lineLogin(env: Env = process.env): LineLogin {
  const { LINE_LOGIN_CHANNEL_ID: channelId, LINE_LOGIN_CHANNEL_SECRET: channelSecret } = env;
  if (channelId && channelSecret) {
    return {
      channelId,
      channelSecret,
      authorizeUrl: "https://access.line.me",
      apiUrl: "https://api.line.me",
    };
  }
  if (isLocal(env) && !channelId && !channelSecret) {
    const url = env.LINE_STAND_IN_URL ?? STAND_IN_URL;
    return { channelId: "stand-in", channelSecret: "stand-in-secret", authorizeUrl: url, apiUrl: url };
  }
  throw new Error("LINE_LOGIN_CHANNEL_ID or LINE_LOGIN_CHANNEL_SECRET is not set");
}

/** The page at LINE where somebody logs in and then comes back to `redirectUri`. */
export function authorizeAddress(
  line: LineLogin,
  login: { redirectUri: string; state: string; nonce: string; challenge: string },
): string {
  const url = new URL("/oauth2/v2.1/authorize", line.authorizeUrl);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: line.channelId,
    redirect_uri: login.redirectUri,
    state: login.state,
    scope: "openid profile",
    nonce: login.nonce,
    code_challenge: login.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.href;
}

/** Trades the code that somebody brought back from LINE for their ID token. */
export async function exchangeCode(
  line: LineLogin,
  login: { code: string; redirectUri: string; verifier: string },
): Promise<string> {
  const answer = await post(line, "/oauth2/v2.1/token", {
    grant_type: "authorization_code",
    code: login.code,
    redirect_uri: login.redirectUri,
    client_id: line.channelId,
    client_secret: line.channelSecret,
    code_verifier: login.verifier,
  });
  const parsed = z.object({ id_token: z.string() }).safeParse(answer);
  if (!parsed.success) throw new LineRefused("LINE gave no ID token");
  return parsed.data.id_token;
}

/**
 * Asks LINE who this token belongs to. The only way we learn somebody's LINE
 * user ID: one that a browser tells us could be anybody's.
 */
export async function verifyLineToken(
  line: LineLogin,
  idToken: string,
  nonce?: string,
  fetcher: typeof fetch = fetch,
): Promise<Identity> {
  const answer = await post(
    line,
    "/oauth2/v2.1/verify",
    { id_token: idToken, client_id: line.channelId, ...(nonce ? { nonce } : {}) },
    fetcher,
  );
  const parsed = z
    .object({
      iss: z.literal("https://access.line.me"),
      aud: z.literal(line.channelId),
      exp: z.number().min(Date.now() / 1000),
      sub: z.string().min(1),
      name: z.string().optional(),
      nonce: nonce ? z.literal(nonce) : z.string().optional(),
    })
    .safeParse(answer);
  if (!parsed.success) throw new LineRefused("LINE does not confirm this token");
  return { channel: "line", externalId: parsed.data.sub, name: parsed.data.name ?? null };
}

async function post(
  line: LineLogin,
  path: string,
  form: Record<string, string>,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const response = await fetcher(new URL(path, line.apiUrl), {
    method: "POST",
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Never put the answer in the error: it can hold tokens and names.
  const code = `status ${response.status}`;
  if (response.status >= 500) throw Object.assign(new Error("LINE is out of order"), { code });
  if (!response.ok) throw new LineRefused("LINE refused", code);
  return response.json();
}
