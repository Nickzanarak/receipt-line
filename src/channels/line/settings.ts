import { type Env, isLocal } from "@/lib/env";

/** Where `npm run line:dev` answers in LINE's place. */
const STAND_IN_URL = "http://127.0.0.1:54330";

/** The Messaging API channel of our LINE Official Account. */
export interface LineBot {
  channelId: string;
  channelSecret: string;
  apiUrl: string;
  /** LINE hands out pictures and files at another address. */
  dataUrl: string;
}

/** Null while the bot has not been set up, so that the website runs without it. */
export function lineBot(env: Env = process.env): LineBot | null {
  const { LINE_BOT_CHANNEL_ID: channelId, LINE_BOT_CHANNEL_SECRET: channelSecret } = env;
  if (channelId && channelSecret) {
    return {
      channelId,
      channelSecret,
      apiUrl: "https://api.line.me",
      dataUrl: "https://api-data.line.me",
    };
  }
  if (!isLocal(env) || channelId || channelSecret) return null;
  const url = env.LINE_STAND_IN_URL ?? STAND_IN_URL;
  return { channelId: "stand-in", channelSecret: "stand-in-secret", apiUrl: url, dataUrl: url };
}
