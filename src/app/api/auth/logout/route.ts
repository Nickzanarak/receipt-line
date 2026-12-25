import { type NextRequest, NextResponse } from "next/server";
import { isFromOurSite } from "@/app/api/auth/same-site";
import { SESSION_COOKIE } from "@/auth/session";

export async function POST(request: NextRequest) {
  if (!isFromOurSite(request)) return new NextResponse(null, { status: 403 });
  const response = NextResponse.redirect(`${request.nextUrl.origin}/login`, 303);
  response.cookies.set({ name: SESSION_COOKIE, value: "", path: "/", maxAge: 0 });
  return response;
}
