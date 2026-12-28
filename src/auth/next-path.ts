/** Where somebody lands after logging in. */
export const HOME = "/app";

/** The page to go on to, but only if it is on our own site. */
export function nextPath(wanted: string | null | undefined): string {
  const here = "https://here.invalid";
  if (!wanted?.startsWith("/") || !URL.canParse(wanted, here)) return HOME;
  const url = new URL(wanted, here);
  const path = url.pathname + url.search + url.hash;
  // A path that starts with two slashes would be read as another site.
  return url.origin === here && !path.startsWith("//") ? path : HOME;
}

/** Where somebody lands whom LINE knows and we do not yet. */
export const newcomerPath = (wanted: string | null | undefined): "/waiting" | "/sign-up" =>
  wanted === "/waiting" ? "/waiting" : "/sign-up";
