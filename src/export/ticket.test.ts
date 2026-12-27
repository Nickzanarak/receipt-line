import { afterEach, expect, test, vi } from "vitest";
import { sessionCookie } from "@/auth/session";
import { makeTicket, openTicket } from "@/export/ticket";

const userId = crypto.randomUUID();
const what = { file: "excel", from: "2026-12-01", to: "2026-12-31" } as const;
afterEach(() => void vi.useRealTimers());

test("says who wants what, for five minutes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const ticket = await makeTicket(userId, what);
  vi.setSystemTime(Date.now() + 4 * 60_000);
  expect(await openTicket(ticket)).toEqual({ userId, what });
  vi.setSystemTime(Date.now() + 61_000);
  expect(await openTicket(ticket)).toBeNull();
});

test("nothing else opens", async () => {
  const ticket = await makeTicket(userId, what);
  const [head, body, end] = ticket.split(".");
  const changed = Buffer.from(Buffer.from(body, "base64url").toString().replace("2026-12-01", "2020-12-01")).toString("base64url");
  const { value: session } = await sessionCookie({ userId });
  for (const text of [[head, changed, end].join("."), session, "", "x"]) expect(await openTicket(text)).toBeNull();
});
