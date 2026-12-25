import type { NextRequest } from "next/server";

/** Whether a page of our own site sent this. Browsers do not let a page lie about it. */
export const isFromOurSite = (request: NextRequest) =>
  request.headers.get("origin") === request.nextUrl.origin;
