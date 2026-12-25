import { z } from "zod";
import { openSigned, signed } from "@/auth/signed";

const LoginSchema = z.object({
  state: z.string(),
  nonce: z.string(),
  verifier: z.string(),
  next: z.string(),
});
/** What we have to remember while somebody is at LINE. */
type Login = z.infer<typeof LoginSchema>;

export const LOGIN_COOKIE = "line-login";
export const LOGIN_PATH = "/api/auth/line";
export const CALLBACK_PATH = "/api/auth/line/callback";
// As long as LINE's own code lives.
const SECONDS = 10 * 60;

export async function loginCookie(login: Login) {
  return {
    name: LOGIN_COOKIE,
    value: await signed("line-login", login, SECONDS),
    httpOnly: true,
    secure: true,
    // The way back from LINE is a link from another site: "strict" would lose it.
    sameSite: "lax",
    path: LOGIN_PATH,
    maxAge: SECONDS,
  } as const;
}

export const openLogin = (cookie: string | undefined) =>
  openSigned("line-login", cookie, LoginSchema);
