import { z } from "zod";
import { openSigned, signed } from "@/auth/signed";

// The browser inside LINE cannot save files, and the one outside it is not
// logged in. So the address of a download says itself who asked for what.

const SECONDS = 5 * 60;
const TicketSchema = z.strictObject({
  userId: z.uuid(),
  what: z.discriminatedUnion("file", [
    z.strictObject({ file: z.literal("excel"), from: z.iso.date(), to: z.iso.date() }),
    z.strictObject({ file: z.literal("everything"), part: z.int().positive() }),
  ]),
});
type Ticket = z.infer<typeof TicketSchema>;

export const makeTicket = (userId: string, what: Ticket["what"]): Promise<string> =>
  signed("download", { userId, what }, SECONDS);

/** Null when it is too old or not ours. */
export const openTicket = (text: string): Promise<Ticket | null> => openSigned("download", text, TicketSchema);
