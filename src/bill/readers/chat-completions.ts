import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { PreparedFile } from "@/bill/prepare-file";
import { buildUserText, SYSTEM_PROMPT } from "@/bill/prompt";
import { MAX_OUTPUT_TOKENS, readWithRetry, type Reply } from "@/bill/readers/attempts";
import {
  BillReadError,
  RawBillSchema,
  type BillReader,
  type Effort,
  type ReadContext,
} from "@/bill/types";

type Request = OpenAI.ChatCompletionCreateParamsNonStreaming;

/** Providers that accept OpenAI-style Chat Completions requests, each with its own dialect. */
export type ChatProvider = "openai" | "gemini" | "zai";

export function createChatReader(opts: {
  client: OpenAI;
  provider: ChatProvider;
  model: string;
  effort: Effort;
  timeoutMs: number;
}): BillReader {
  const { client, provider, model, effort, timeoutMs } = opts;
  return {
    async read(file, ctx) {
      // Only OpenAI documents PDF input for this kind of request.
      if (file.kind === "pdf" && provider !== "openai") {
        throw new BillReadError(model, "unsupported_file", null);
      }
      const request: Request = {
        model,
        messages: buildMessages(provider, file, ctx),
        ...dialect(provider, effort),
      };
      return readWithRetry({
        model,
        timeoutMs,
        errors: OpenAI,
        ask: async (timeout) =>
          toReply(await client.chat.completions.create(request, { timeout, maxRetries: 0 })),
      });
    },
  };
}

function dialect(provider: ChatProvider, effort: Effort): Partial<Request> {
  switch (provider) {
    case "openai":
      return {
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        reasoning_effort: effort,
        response_format: zodResponseFormat(RawBillSchema, "bill"),
        store: false,
      };
    case "gemini":
      return {
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        reasoning_effort: effort === "none" ? "minimal" : effort,
        response_format: zodResponseFormat(RawBillSchema, "bill"),
      };
    case "zai": {
      // `thinking` is Z.ai's own setting, unknown to the OpenAI types.
      const zai: Partial<Request> & { thinking: { type: "enabled" | "disabled" } } = {
        max_tokens: MAX_OUTPUT_TOKENS,
        thinking: { type: effort === "none" ? "disabled" : "enabled" },
      };
      return zai;
    }
  }
}

function buildMessages(
  provider: ChatProvider,
  file: PreparedFile,
  ctx: ReadContext,
): Request["messages"] {
  return [
    { role: "system", content: provider === "zai" ? PROMPT_WITH_SCHEMA : SYSTEM_PROMPT },
    { role: "user", content: [toPart(file), { type: "text", text: buildUserText(ctx) }] },
  ];
}

/** For providers that cannot be given a schema to enforce. */
const PROMPT_WITH_SCHEMA = `${SYSTEM_PROMPT}

Answer with one JSON object and nothing else. It must match this JSON Schema:
${JSON.stringify(z.toJSONSchema(RawBillSchema))}`;

function toPart(file: PreparedFile): OpenAI.ChatCompletionContentPart {
  return file.kind === "pdf"
    ? {
        type: "file",
        file: { filename: "bill.pdf", file_data: `data:application/pdf;base64,${file.base64}` },
      }
    : { type: "image_url", image_url: { url: `data:${file.mediaType};base64,${file.base64}` } };
}

function toReply(completion: OpenAI.ChatCompletion): Reply {
  return {
    inputTokens: completion.usage?.prompt_tokens ?? 0,
    outputTokens: completion.usage?.completion_tokens ?? 0,
    outcome: toOutcome(completion.choices?.[0]),
  };
}

function toOutcome(choice: OpenAI.ChatCompletion.Choice | undefined): Reply["outcome"] {
  if (choice?.message.refusal) return { failed: "refusal" };

  // Z.ai adds finish reasons that the OpenAI types do not list.
  switch (choice?.finish_reason as string | undefined) {
    case "stop":
      return { text: choice?.message.content ?? "" };
    case "content_filter":
    case "sensitive":
      return { failed: "refusal" };
    case "length":
    case "model_context_window_exceeded":
      return { failed: "truncated" };
    default:
      return { failed: "api" };
  }
}
