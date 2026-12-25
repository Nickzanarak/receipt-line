import { createHash, randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { CALLBACK_PATH, loginCookie } from "@/app/api/auth/line/login-cookie";
import { authorizeAddress, lineLogin } from "@/auth/line";
import { nextPath } from "@/auth/next-path";

const random = () => randomBytes(32).toString("base64url");

/** Sends somebody to LINE to log in. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const [state, nonce, verifier] = [random(), random(), random()];
  const response = NextResponse.redirect(
    authorizeAddress(lineLogin(), {
      redirectUri: origin + CALLBACK_PATH,
      state,
      nonce,
      challenge: createHash("sha256").update(verifier).digest("base64url"),
    }),
  );
  const next = nextPath(searchParams.get("next"));
  response.cookies.set(await loginCookie({ state, nonce, verifier, next }));
  return response;
}
