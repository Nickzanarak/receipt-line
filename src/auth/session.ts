import { z } from "zod";
import { openSigned, signed } from "@/auth/signed";

const IdentitySchema = z.object({
  channel: z.literal("line"),
  externalId: z.string().min(1),
  /** As they call themselves in the chat app. */
  name: z.string().nullable(),
});
/** Who somebody is in a chat app, checked with that app. */
export type Identity = z.infer<typeof IdentitySchema>;

const SessionSchema = z.union([
  z.strictObject({ userId: z.uuid() }),
  z.strictObject({ identity: IdentitySchema }),
]);
/** A person with a business, or somebody who still has to sign up. */
export type Session = z.infer<typeof SessionSchema>;

export const SESSION_COOKIE = "session";
const SECONDS = 30 * 24 * 60 * 60;

export async function sessionCookie(session: Session) {
  return {
    name: SESSION_COOKIE,
    value: await signed("session", session, SECONDS),
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SECONDS,
  } as const;
}

export const openSession = (cookie: string | undefined): Promise<Session | null> =>
  openSigned("session", cookie, SessionSchema);
