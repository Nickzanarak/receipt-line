import type { Incoming } from "@/chat/types";
import { stableId } from "@/lib/stable-id";

/** The ID under which we keep the file of a chat message. */
export const billFileId = (
  businessId: string,
  { channel, messageId }: Pick<Incoming, "channel"> & { messageId: string },
) => stableId(businessId, channel, messageId);
