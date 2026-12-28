import { z } from "zod";
import { createLineApi, LineError } from "@/channels/line/api";
import { toMessages, type WebLink } from "@/channels/line/card";
import type { LineBot } from "@/channels/line/settings";
import type { Answer } from "@/chat/types";
import type { ChatChannel, Delivery } from "@/chat/work";
import { MAX_FILE_MB } from "@/entries/allowance";
import { logError } from "@/lib/log";

const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
/** Longer than reading a bill usually takes. Our answer ends it. */
const BUSY_SECONDS = 40;

const Sent = z.object({ sentMessages: z.array(z.object({ id: z.string() })) });
const Refusal = z.object({ message: z.string() });

export function createLineChannel(
  bot: LineBot,
  webLink: WebLink,
  fetcher: typeof fetch = fetch,
): ChatChannel {
  const api = createLineApi(bot, fetcher);

  async function push(sender: string, answers: Answer[], key: string): Promise<Delivery> {
    try {
      const input = { to: sender, messages: toMessages(answers, webLink) };
      return sentAs(answers, await api.call("POST", "/v2/bot/message/push", input, { "x-line-retry-key": key }));
    } catch (error) {
      if (!(error instanceof LineError)) throw error;
      // An earlier attempt did arrive. LINE repeats what it answered then.
      if (error.status === 409) return sentAs(answers, error.answer);
      if (error.status === 429 && /monthly limit/i.test(reasonOf(error))) return "quota_used_up";
      throw error;
    }
  }

  return {
    async busy(sender) {
      const input = { chatId: sender, loadingSeconds: BUSY_SECONDS };
      await api
        .call("POST", "/v2/bot/chat/loading/start", input)
        .catch((error) => logError("could not show that we are working", error));
    },

    async download(messageId) {
      const path = `/v2/bot/message/${encodeURIComponent(messageId)}/content`;
      const response = await api.data(path);
      if (response.status === 410) return "gone";
      if (response.status === 404) return "not_found";
      if (response.status !== 200) throw new LineError("a download", response.status, null);
      return readUpTo(MAX_FILE_BYTES, response);
    },

    async deliver({ sender, replyToken }, answers, key) {
      if (replyToken) {
        try {
          const input = { replyToken, messages: toMessages(answers, webLink) };
          return sentAs(answers, await api.call("POST", "/v2/bot/message/reply", input));
        } catch (error) {
          // Too old or already used. Anything else would fail in a push as well.
          const isSpent =
            error instanceof LineError && error.status === 400 && /reply token/i.test(reasonOf(error));
          if (!isSpent) throw error;
        }
      }
      return push(sender, answers, key);
    },
  };
}

const reasonOf = (error: LineError) => Refusal.safeParse(error.answer).data?.message ?? "";

function sentAs(answers: Answer[], answer: unknown): Delivery {
  const messages = Sent.safeParse(answer).data?.sentMessages ?? [];
  return {
    sent: messages.map(({ id: messageId }, i) => {
      const about = answers[i];
      return { messageId, entryId: about?.kind === "card" ? about.entry.id : null };
    }),
  };
}

async function readUpTo(limit: number, response: Response): Promise<Uint8Array | "too_large"> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return "too_large";
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
