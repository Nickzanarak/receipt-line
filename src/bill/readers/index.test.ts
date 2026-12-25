import { expect, test } from "vitest";
import { createBillReader } from "@/bill/readers";
import { ctx, photo, sampleRaw, scriptedFetch } from "../../../tests/helpers/bill-reader";

test("the settings alone choose the model", async () => {
  const { fetch, sent } = scriptedFetch({
    body: {
      choices: [
        { index: 0, finish_reason: "stop", message: { content: JSON.stringify(sampleRaw()) } },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    },
  });
  const env = { BILL_MODEL: "gpt-6-luna", BILL_EFFORT: "low", OPENAI_API_KEY: "k" };
  await createBillReader({ env, fetch }).read(photo, ctx);
  expect(sent[0].body).toMatchObject({ model: "gpt-6-luna", reasoning_effort: "low" });
});

test.each([
  [{}, "BILL_MODEL"],
  [{ BILL_MODEL: "gpt-6-luna" }, "BILL_EFFORT"],
  [{ BILL_MODEL: "gpt-6-luna", BILL_EFFORT: "turbo" }, "BILL_EFFORT"],
  [{ BILL_MODEL: "gpt-6-luna", BILL_EFFORT: "none" }, "OPENAI_API_KEY"],
  [{ BILL_MODEL: "gemini-3.5-flash-lite", BILL_EFFORT: "none" }, "GEMINI_API_KEY"],
  [{ BILL_MODEL: "glm-4.6v-flashx", BILL_EFFORT: "none" }, "ZAI_API_KEY"],
  [{ BILL_MODEL: "claude-haiku-5-5", BILL_EFFORT: "none" }, "ANTHROPIC_API_KEY"],
  [{ BILL_MODEL: "deepseek-flash", BILL_EFFORT: "none" }, "deepseek-flash"],
])("%j fails at start and names %s", (env, name) => {
  expect(() => createBillReader({ env })).toThrow(name);
});
