import { expect, test } from "vitest";
import { costUsd } from "@/bill/pricing";

const usage = (model: string, inputTokens: number, outputTokens: number) => ({
  model,
  inputTokens,
  outputTokens,
  ms: 1,
});

test.each([
  ["gpt-6-luna", 0.6],
  ["glm-4.6v-flashx", 0.44],
  ["glm-5.3-flash", 0.65],
  ["gemini-3.5-flash-lite", 2.8],
  ["claude-haiku-5-5", 0.6],
  ["claude-sonnet-5-6", 12],
  ["claude-opus-5-6", 24],
])("a million tokens each way on %s costs $%d", (model, usd) => {
  expect(costUsd(usage(model, 1_000_000, 1_000_000))).toBeCloseTo(usd, 10);
});

test("input and output have their own price", () => {
  expect(costUsd(usage("gpt-6-luna", 6000, 600))).toBeCloseTo(0.0009, 10);
});

test.each(["gpt-99", "toString"])("a model without a price is an error: %s", (model) => {
  expect(() => costUsd(usage(model, 1, 1))).toThrow(model);
});
