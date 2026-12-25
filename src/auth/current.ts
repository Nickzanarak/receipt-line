import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { type Actor, findActor } from "@/auth/actor";
import { HOME } from "@/auth/next-path";
import { type Identity, openSession, type Session, SESSION_COOKIE } from "@/auth/session";
import { getDb } from "@/db/client";

/** For pages and server actions. Read it inside <Suspense>. */
export async function readSession(): Promise<Session | null> {
  return openSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/** The person behind this request. Sends everybody else to the login. */
export async function requireActor(): Promise<Actor> {
  const session = await readSession();
  const actor = session && "userId" in session ? await findActor(getDb(), session.userId) : null;
  return actor ?? redirect(session && "identity" in session ? "/sign-up" : "/login");
}

/** Somebody whom LINE knows and we do not yet. Sends everybody else where they belong. */
export async function requireNewcomer(): Promise<Identity> {
  const session = await readSession();
  if (!session) redirect("/login");
  return "identity" in session ? session.identity : redirect(HOME);
}
