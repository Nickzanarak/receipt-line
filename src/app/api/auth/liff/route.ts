import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isFromOurSite } from "@/app/api/auth/same-site";
import { sessionFor } from "@/auth/actor";
import { lineLogin, LineRefused, verifyLineToken } from "@/auth/line";
import { newcomerPath, nextPath } from "@/auth/next-path";
import { sessionCookie } from "@/auth/session";
import { getDb } from "@/db/client";
import { logError } from "@/lib/log";

const Body = z.object({ idToken: z.string(), next: z.string().nullish() });

/** Logs in somebody who opened our site inside the LINE app. */
export async function POST(request: NextRequest) {
  if (!isFromOurSite(request)) return new NextResponse(null, { status: 403 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return new NextResponse(null, { status: 400 });

  try {
    const identity = await verifyLineToken(lineLogin(), body.data.idToken);
    const session = await sessionFor(getDb(), identity);
    const next = "userId" in session ? nextPath(body.data.next) : newcomerPath(body.data.next);
    const response = NextResponse.json({ next });
    response.cookies.set(await sessionCookie(session));
    return response;
  } catch (error) {
    // The page logs in again by itself when it gets a 401.
    if (error instanceof LineRefused) return new NextResponse(null, { status: 401 });
    logError("login inside LINE failed", error);
    return new NextResponse(null, { status: 502 });
  }
}
