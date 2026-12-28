import { type NextRequest, NextResponse } from "next/server";
import { CALLBACK_PATH, LOGIN_COOKIE, LOGIN_PATH, openLogin } from "@/app/api/auth/line/login-cookie";
import { sessionFor } from "@/auth/actor";
import { exchangeCode, lineLogin, verifyLineToken } from "@/auth/line";
import { newcomerPath } from "@/auth/next-path";
import { type Session, sessionCookie } from "@/auth/session";
import { getDb } from "@/db/client";
import { logError } from "@/lib/log";

/** Where LINE sends somebody back to. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const login = await openLogin(request.cookies.get(LOGIN_COOKIE)?.value);
  const back = (path: string) => {
    const response = NextResponse.redirect(origin + path);
    response.cookies.set({ name: LOGIN_COOKIE, value: "", path: LOGIN_PATH, maxAge: 0 });
    return response;
  };

  // Otherwise another person could log you in to their own account.
  if (!login || searchParams.get("state") !== login.state) return back("/login?problem=expired");
  const code = searchParams.get("code");
  if (!code) {
    const cancelled = searchParams.get("error")?.toUpperCase() === "ACCESS_DENIED";
    return back(`/login?problem=${cancelled ? "cancelled" : "line"}`);
  }

  let session: Session;
  try {
    const line = lineLogin();
    const redirectUri = origin + CALLBACK_PATH;
    const idToken = await exchangeCode(line, { code, redirectUri, verifier: login.verifier });
    session = await sessionFor(getDb(), await verifyLineToken(line, idToken, login.nonce));
  } catch (error) {
    logError("line login failed", error);
    return back("/login?problem=line");
  }

  const response = back("userId" in session ? login.next : newcomerPath(login.next));
  response.cookies.set(await sessionCookie(session));
  return response;
}
