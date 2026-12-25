import { describe, expect, test } from "vitest";
import { createBillReader } from "@/bill/readers";
import type { Effort } from "@/bill/types";
import {
  ctx,
  cutOff,
  pdf,
  photo,
  sampleRaw,
  scriptedFetch,
  silentFetch,
} from "../../../tests/helpers/bill-reader";

const good = JSON.stringify(sampleRaw());
const env = { OPENAI_API_KEY: "openai-key", GEMINI_API_KEY: "gemini-key", ZAI_API_KEY: "zai-key" };

const reply = (content: string | null, finish_reason = "stop", refusal: string | null = null) => ({
  body: {
    id: "chat_1",
    object: "chat.completion",
    choices: [{ index: 0, finish_reason, message: { role: "assistant", content, refusal } }],
    usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 },
  },
});

const reader = (fetch: typeof globalThis.fetch, model = "gpt-6-luna", effort: Effort = "none") =>
  createBillReader({ model, effort, env, fetch });

describe("request", () => {
  test.each([
    ["gpt-6-luna", "https://api.openai.com/v1/chat/completions", "openai-key"],
    [
      "gemini-3.5-flash-lite",
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      "gemini-key",
    ],
    ["glm-4.6v-flashx", "https://api.z.ai/api/paas/v4/chat/completions", "zai-key"],
  ])("%s goes to its own address with its own key", async (model, url, key) => {
    const { fetch, sent } = scriptedFetch(reply(good));
    const { raw, usage } = await reader(fetch, model).read(photo, ctx);

    expect(raw).toEqual(sampleRaw());
    expect(usage).toMatchObject({ model, inputTokens: 1000, outputTokens: 200 });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(url);
    expect(sent[0].headers.get("authorization")).toBe(`Bearer ${key}`);
    expect(sent[0].headers.get("x-stainless-timeout")).toBe("40");
    expect(sent[0].body.model).toBe(model);

    const [system, user] = sent[0].body.messages;
    expect(system.role).toBe("system");
    expect(system.content).toContain("เงินทอน");
    expect(user.content[0]).toEqual({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${photo.base64}` },
    });
    expect(user.content[1].text).toContain("ค่าเดินทาง");
    expect(JSON.stringify(sent[0].body)).not.toContain("สมชาย");
  });

  test("OpenAI: strict schema, not stored, thinking off", async () => {
    const { fetch, sent } = scriptedFetch(reply(good), reply(good));
    await reader(fetch).read(photo, ctx);
    await reader(fetch, "gpt-6-luna", "medium").read(photo, ctx);
    expect(sent[0].body).toMatchObject({
      max_completion_tokens: 16000,
      store: false,
      reasoning_effort: "none",
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
    expect(sent[1].body.reasoning_effort).toBe("medium");
  });

  test("strict schema requires every field and allows no others", async () => {
    const { fetch, sent } = scriptedFetch(reply(good));
    await reader(fetch).read(photo, ctx);
    const { schema } = sent[0].body.response_format.json_schema;
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(sampleRaw()).sort());
    expect([...schema.properties.fields.required].sort()).toEqual(
      Object.keys(sampleRaw().fields).sort(),
    );
  });

  test("Gemini: strict schema, and minimal is the least thinking it allows", async () => {
    const { fetch, sent } = scriptedFetch(reply(good));
    await reader(fetch, "gemini-3.5-flash-lite").read(photo, ctx);
    expect(sent[0].body).toMatchObject({
      reasoning_effort: "minimal",
      response_format: { type: "json_schema" },
    });
    expect(sent[0].body.store).toBeUndefined();
  });

  test("GLM: schema goes in the instructions, thinking is on or off", async () => {
    const { fetch, sent } = scriptedFetch(reply(good), reply(good));
    await reader(fetch, "glm-4.6v-flashx", "none").read(photo, ctx);
    await reader(fetch, "glm-4.6v-flashx", "low").read(photo, ctx);
    expect(sent[0].body).toMatchObject({ max_tokens: 16000, thinking: { type: "disabled" } });
    expect(sent[1].body.thinking).toEqual({ type: "enabled" });
    for (const unsupported of ["response_format", "reasoning_effort", "store"]) {
      expect(sent[0].body[unsupported]).toBeUndefined();
    }
    expect(sent[0].body.messages[0].content).toContain('"slipRef"');
  });

  test("a PDF goes to OpenAI and is refused for the others before any call", async () => {
    const { fetch, sent } = scriptedFetch(reply(good));
    await reader(fetch).read(pdf, ctx);
    expect(sent[0].body.messages[1].content[0]).toEqual({
      type: "file",
      file: { filename: "bill.pdf", file_data: `data:application/pdf;base64,${pdf.base64}` },
    });
    for (const model of ["gemini-3.5-flash-lite", "glm-4.6v-flashx"]) {
      await expect(reader(fetch, model).read(pdf, ctx)).rejects.toMatchObject({
        code: "unsupported_file",
        usage: null,
      });
    }
    expect(sent).toHaveLength(1);
  });
});

describe("answers", () => {
  test.each([
    ["a code fence", "```json\n" + good + "\n```"],
    ["GLM box markers", `<|begin_of_box|>${good}<|end_of_box|>`],
  ])("reads JSON inside %s", async (_name, content) => {
    const { fetch } = scriptedFetch(reply(content));
    expect((await reader(fetch, "glm-4.6v-flashx").read(photo, ctx)).raw).toEqual(sampleRaw());
  });

  test("retries once after a bad answer and adds up the usage", async () => {
    const { fetch, sent } = scriptedFetch(reply(null), reply(good));
    const { usage } = await reader(fetch).read(photo, ctx);
    expect(usage).toMatchObject({ inputTokens: 2000, outputTokens: 400 });
    expect(sent).toHaveLength(2);
  });

  test.each([
    ["a refusal", reply(null, "stop", "I can't help with that"), "refusal"],
    ["OpenAI's content filter", reply(null, "content_filter"), "refusal"],
    ["GLM's content filter", reply(null, "sensitive"), "refusal"],
    ["the output limit", reply(good, "length"), "truncated"],
    ["GLM's context limit", reply(null, "model_context_window_exceeded"), "truncated"],
    ["GLM's network error", reply(null, "network_error"), "api"],
    ["an answer without choices", { body: { id: "chat_1", choices: [] } }, "api"],
  ])("does not retry %s", async (_name, answer, code) => {
    const { fetch, sent } = scriptedFetch(answer);
    await expect(reader(fetch).read(photo, ctx)).rejects.toMatchObject({ code });
    expect(sent).toHaveLength(1);
  });
});

describe("failures", () => {
  test("times out", async () => {
    const slow = createBillReader({
      model: "gpt-6-luna",
      effort: "none",
      env,
      timeoutMs: 30,
      fetch: silentFetch,
    });
    await expect(slow.read(photo, ctx)).rejects.toMatchObject({ code: "timeout" });
  });

  const broken = (body: BodyInit | null) => async () =>
    new Response(body, { headers: { "content-type": "application/json" } });
  test.each([
    ["a connection that drops halfway", broken(cutOff())],
    ["JSON that is not JSON", broken("ร้านกาแฟดี 1,284.00")],
    ["an empty answer", broken("null")],
    ["an answer without a message", broken('{"choices":[{"index":0,"finish_reason":"stop"}]}')],
  ])("%s is an outage, and nothing of the answer is kept", async (_name, fetch) => {
    const error = await reader(fetch).read(photo, ctx).catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "BillReadError", code: "api" });
    expect((error as Error).message).not.toContain("กาแฟดี");
    expect(error).not.toHaveProperty("cause");
  });

  test.each([400, 413, 422])("HTTP %i means this bill is refused, not an outage", async (status) => {
    const { fetch } = scriptedFetch({ status, body: { error: { message: "x" } } });
    await expect(reader(fetch).read(photo, ctx)).rejects.toMatchObject({ code: "rejected" });
  });

  test("reports an HTTP error once, without the response text", async () => {
    const { fetch, sent } = scriptedFetch({
      status: 429,
      body: { error: { code: "1302", message: "ร้านกาแฟดี 1,284.00" } },
    });
    const error = await reader(fetch, "glm-4.6v-flashx").read(photo, ctx).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "api", message: "glm-4.6v-flashx: api (HTTP 429, 1302)" });
    expect(error).not.toHaveProperty("cause");
    expect(sent).toHaveLength(1);
  });
});
