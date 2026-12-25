import type { Liff } from "@line/liff";

interface Options {
  liff: Pick<Liff, "init" | "getIDToken" | "isInClient" | "logout">;
  liffId: string;
  /** The page they wanted. LINE only puts it in the address during init. */
  next: () => string | null;
  /** Whether this already started again once. */
  secondTry: boolean;
  fetch?: typeof fetch;
}

/**
 * Logs in somebody who opened a link from the LINE chat, where LINE already
 * knows them. Says where to go, or to load the page again. Throws when that
 * cannot help either.
 *
 * LINE does not support its ordinary login inside its app, so there the page
 * starts again to get a fresh token. An ordinary browser gets the ordinary login.
 */
export async function logInInsideLine({
  liff,
  liffId,
  next,
  secondTry,
  fetch: send = fetch,
}: Options): Promise<{ go: string } | "start again"> {
  let idToken: string | null = null;
  try {
    await liff.init({ liffId });
    idToken = liff.getIDToken();
  } catch (error) {
    if (liff.isInClient()) throw error;
  }
  if (!idToken) {
    if (liff.isInClient()) throw new Error("LINE gave no ID token");
    return { go: webLogin(next()) };
  }

  const response = await send("/api/auth/liff", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken, next: next() }),
  });
  if (response.status === 401 && !liff.isInClient()) return { go: webLogin(next()) };
  if (response.status === 401 && !secondTry) {
    liff.logout();
    return "start again";
  }
  if (!response.ok) throw new Error(`Login answered with status ${response.status}`);
  return { go: ((await response.json()) as { next: string }).next };
}

export const webLogin = (next: string | null) =>
  `/api/auth/line${next ? `?${new URLSearchParams({ next })}` : ""}`;
