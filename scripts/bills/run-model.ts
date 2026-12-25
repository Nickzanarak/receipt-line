import { costUsd } from "@/bill/pricing";
import type { ReadResult } from "@/bill/read-bill";
import type { Label } from "./label";

const AT_ONCE = 6;
/** Roughly what one photo, our instructions and the answer add up to. */
const TYPICAL = { inputTokens: 6000, outputTokens: 600 };

export function estimateUsd(model: string, bills: number): number {
  return costUsd({ model, ...TYPICAL, ms: 0 }) * bills;
}

export async function runAll(
  labels: Label[],
  read: (file: string) => Promise<ReadResult>,
): Promise<Map<string, ReadResult>> {
  const results = new Map<string, ReadResult>();
  const waiting = labels.map(({ file }) => file);
  const work = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      results.set(file, await read(file));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return results;
}
