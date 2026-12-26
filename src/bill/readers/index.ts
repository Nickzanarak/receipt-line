import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { z } from "zod";
import { buildUserText, SYSTEM_PROMPT } from "@/bill/prompt";
import { type ChatProvider, createChatAi } from "@/bill/readers/chat-completions";
import { createClaudeAi } from "@/bill/readers/claude";
import { type AskAi, type BillReader, type Effort, RawBillSchema } from "@/bill/types";

const DEFAULT_TIMEOUT_MS = 40_000;
const EffortSchema = z.enum(["none", "low", "medium", "high"] satisfies Effort[]);

const CHAT_PROVIDERS: Record<
  string,
  { provider: ChatProvider; keyName: string; baseURL: string }
> = {
  gpt: { provider: "openai", keyName: "OPENAI_API_KEY", baseURL: "https://api.openai.com/v1" },
  gemini: {
    provider: "gemini",
    keyName: "GEMINI_API_KEY",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  },
  glm: { provider: "zai", keyName: "ZAI_API_KEY", baseURL: "https://api.z.ai/api/paas/v4/" },
};

interface AiOptions {
  env: Record<string, string | undefined>;
  model?: string;
  effort?: Effort;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

/** Reads bills with the AI that the settings name. */
export const createBillReader = (opts: AiOptions): BillReader => billReader(createAi(opts));

export const billReader = (ask: AskAi): BillReader => ({
  async read(file, ctx) {
    const question = { system: SYSTEM_PROMPT, file, text: buildUserText(ctx), schema: RawBillSchema, name: "bill" };
    const { answer: raw, usage } = await ask(question);
    return { raw, usage };
  },
});

/**
 * Connects to the AI named by BILL_MODEL. The first word of the model ID
 * decides the provider, so switching AI is a change of settings, not of code.
 * Throws at start-up when a setting is missing.
 */
export function createAi(opts: AiOptions): AskAi {
  const { env, fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;
  const model = opts.model ?? required(env, "BILL_MODEL");
  const effort = opts.effort ?? parseEffort(env);
  const family = model.split("-")[0];

  if (family === "claude") {
    const apiKey = required(env, "ANTHROPIC_API_KEY");
    const client = new Anthropic({ apiKey, authToken: null, fetch });
    return createClaudeAi({ client, model, effort, timeoutMs });
  }

  const chat = Object.hasOwn(CHAT_PROVIDERS, family) ? CHAT_PROVIDERS[family] : undefined;
  if (!chat) throw new Error(`No AI provider is set up for model "${model}"`);
  // organization and project are set so that OpenAI account IDs found in the
  // environment are never sent to another provider.
  const client = new OpenAI({
    apiKey: required(env, chat.keyName),
    baseURL: chat.baseURL,
    organization: null,
    project: null,
    fetch,
  });
  return createChatAi({ client, provider: chat.provider, model, effort, timeoutMs });
}

function parseEffort(env: Record<string, string | undefined>): Effort {
  const parsed = EffortSchema.safeParse(env.BILL_EFFORT);
  if (!parsed.success) {
    throw new Error(`BILL_EFFORT must be one of: ${EffortSchema.options.join(", ")}`);
  }
  return parsed.data;
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing setting ${name}`);
  return value;
}
