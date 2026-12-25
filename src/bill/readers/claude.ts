import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { PreparedFile } from "@/bill/prepare-file";
import { buildUserText, SYSTEM_PROMPT } from "@/bill/prompt";
import { MAX_OUTPUT_TOKENS, readWithRetry, type Reply } from "@/bill/readers/attempts";
import { RawBillSchema, type BillReader, type Effort, type ReadContext } from "@/bill/types";

type Request = Anthropic.Beta.MessageCreateParamsNonStreaming;

export function createClaudeReader(opts: {
  client: Anthropic;
  model: string;
  effort: Effort;
  timeoutMs: number;
}): BillReader {
  const { client, model, effort, timeoutMs } = opts;
  return {
    read: (file, ctx) =>
      readWithRetry({
        model,
        timeoutMs,
        errors: Anthropic,
        ask: async (timeout) =>
          toReply(
            await client.beta.messages.create(buildRequest(model, effort, file, ctx), {
              timeout,
              maxRetries: 0,
            }),
          ),
      }),
  };
}

function buildRequest(model: string, effort: Effort, file: PreparedFile, ctx: ReadContext): Request {
  const request: Request = {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: SYSTEM_PROMPT,
    messages: [
      { role: "user", content: [toBlock(file), { type: "text", text: buildUserText(ctx) }] },
    ],
    output_config: {
      effort: effort === "none" ? "low" : effort,
      format: betaZodOutputFormat(RawBillSchema),
    },
  };
  if (model.startsWith("claude-haiku")) {
    // Haiku can switch thinking off. The larger models only go down to "low".
    if (effort === "none") request.thinking = { type: "disabled" };
  } else {
    // Lets another Claude model answer when a safety check declines a harmless bill.
    // Haiku does not offer this.
    request.betas = ["server-side-fallback-2026-07-01"];
    request.fallbacks = "default";
  }
  return request;
}

function toBlock(file: PreparedFile): Anthropic.Beta.BetaContentBlockParam {
  return file.kind === "pdf"
    ? {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: file.base64 },
      }
    : { type: "image", source: { type: "base64", media_type: file.mediaType, data: file.base64 } };
}

function toReply(message: Anthropic.Beta.BetaMessage): Reply {
  return {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    outcome: toOutcome(message),
  };
}

function toOutcome(message: Anthropic.Beta.BetaMessage): Reply["outcome"] {
  switch (message.stop_reason) {
    case "end_turn":
      return {
        text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
      };
    case "schema_enforcement_failed":
      return { failed: "schema" };
    case "refusal":
      return { failed: "refusal" };
    case "max_tokens":
    case "model_context_window_exceeded":
      return { failed: "truncated" };
    default:
      return { failed: "api" };
  }
}
