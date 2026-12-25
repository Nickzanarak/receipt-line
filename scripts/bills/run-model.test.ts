import { setTimeout as sleep } from "node:timers/promises";
import { expect, test } from "vitest";
import type { ReadResult } from "@/bill/read-bill";
import { estimateUsd, runAll } from "./run-model";
import { sampleBills } from "./sample-bills";

const labels = sampleBills().map(({ label }) => label);
const done: ReadResult = { ok: false, reason: "not_financial", usage: null, detail: null };

test("reads every bill, six at a time", async () => {
  let running = 0;
  let most = 0;
  const results = await runAll(labels, async () => {
    most = Math.max(most, ++running);
    await sleep(1);
    running--;
    return done;
  });
  expect([...results.keys()].sort()).toEqual(labels.map(({ file }) => file).sort());
  expect(most).toBe(6);
});

test("stops when our own code breaks", async () => {
  const broken = () => Promise.reject(new TypeError("bug"));
  await expect(runAll(labels, broken)).rejects.toThrow("bug");
});

test("the estimate covers every bill once", () => {
  expect(estimateUsd("gpt-6-luna", 60)).toBeCloseTo(0.054, 10);
});
