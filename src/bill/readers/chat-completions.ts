import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { PreparedFile } from "@/bill/prepare-file";
import { askWithRetry, MAX_OUTPUT_TOKENS, type Reply } from "@/bill/readers/attempts";
import { type AskAi, BillReadError, type Effort, type Question } from "@/bill/types";

type Request = OpenAI.ChatCompletionCreateParamsNonStreaming;

/** Providers that accept OpenAI-style Chat Completions requests, each with its own dialect. */
export type ChatProvider = "openai" | "gemini" | "zai";

export function createChatAi(opts: {
  client: OpenAI;
  provider: ChatProvider;
  model: string;
  effort: Effort;
  timeoutMs: number;
}): AskAi {
  const { client, provider, model, effort, timeoutMs } = opts;
  return async (question) => {
    // Only OpenAI documents PDF input for this kind of request.
    if (question.file?.kind === "pdf" && provider !== "openai") {
      throw new BillReadError(model, "unsupported_file", null);
    }
    const request: Request = {
      model,
      messages: buildMessages(provider, question),
      ...dialect(provider, effort, question),
    };
    return askWithRetry({
      model,
      schema: question.schema,
      timeoutMs,
      errors: OpenAI,
      ask: async (timeout) =>
        toReply(await client.chat.completions.create(request, { timeout, maxRetries: 0 })),
    });
  };
}

function dialect<T>(provider: ChatProvider, effort: Effort, { schema, name }: Question<T>): Partial<Request> {
  switch (provider) {
    case "openai":
      return {
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        reasoning_effort: effort,
        response_format: zodResponseFormat(schema, name),
        store: false,
      };
    case "gemini":
      return {
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        reasoning_effort: effort === "none" ? "minimal" : effort,
        response_format: zodResponseFormat(schema, name),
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

function buildMessages<T>(provider: ChatProvider, question: Question<T>): Request["messages"] {
  const { system, file, text } = question;
  return [
    { role: "system", content: provider === "zai" ? withSchema(question) : system },
    { role: "user", content: [...(file ? [toPart(file)] : []), { type: "text", text }] },
  ];
}

/** For providers that cannot be given a schema to enforce. */
const withSchema = <T>({ system, schema }: Question<T>) => `${system}

Answer with one JSON object and nothing else. It must match this JSON Schema:
${JSON.stringify(z.toJSONSchema(schema))}`;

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
