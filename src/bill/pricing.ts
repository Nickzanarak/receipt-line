import type { Usage } from "@/bill/types";

/** US dollars per million tokens, from each provider's price page on 24 Dec 2026. */
const PRICES: Record<string, { input: number; output: number }> = {
  "gpt-6-luna": { input: 0.1, output: 0.5 },
  "glm-4.6v-flashx": { input: 0.04, output: 0.4 },
  "glm-5.3-flash": { input: 0.15, output: 0.5 },
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-opus-5-6": { input: 4, output: 20 },
};

/** What one bill cost to read. Throws for a model we have no price for. */
export function costUsd({ model, inputTokens, outputTokens }: Usage): number {
  if (!Object.hasOwn(PRICES, model)) throw new Error(`No price is set for model "${model}"`);
  const { input, output } = PRICES[model];
  return (inputTokens * input + outputTokens * output) / 1_000_000;
}
