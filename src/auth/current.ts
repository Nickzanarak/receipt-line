import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { type Actor, findActor } from "@/auth/actor";
import { HOME, nextPath } from "@/auth/next-path";
import { type Identity, openSession, type Session, SESSION_COOKIE } from "@/auth/session";
import { getDb } from "@/db/client";

/** For pages and server actions. Read it inside <Suspense>. */
export async function readSession(): Promise<Session | null> {
  return openSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** The person behind this request, looked up once for all parts of a page. */
export const currentActor = cache(async (): Promise<Actor | null> => {
  const session = await readSession();
  return session && "userId" in session ? findActor(getDb(), session.userId) : null;
});

/** The same, but sends everybody else to the login, and from there to `next`. */
export async function requireActor(next = HOME): Promise<Actor> {
  const actor = await currentActor();
  if (actor) return actor;
  const session = await readSession();
  if (session && "identity" in session) redirect("/sign-up");
  const back = nextPath(next);
  redirect(back === HOME ? "/login" : `/login?${new URLSearchParams({ next: back })}`);
}

/** Somebody whom LINE knows and we do not yet. Sends everybody else where they belong. */
export async function requireNewcomer(): Promise<Identity> {
  const session = await readSession();
  if (!session) redirect("/login");
  return "identity" in session ? session.identity : redirect(HOME);
}
