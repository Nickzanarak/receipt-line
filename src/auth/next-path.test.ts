import { expect, test } from "vitest";
import { nextPath } from "@/auth/next-path";

test("goes back to the page somebody wanted to see", () => {
  expect(nextPath("/app/bills?month=2026-12#total")).toBe("/app/bills?month=2026-12#total");
});

test.each([
  [null],
  [""],
  ["app"],
  ["https://evil.example"],
  ["//evil.example"],
  ["//"],
  ["///"],
  ["/\\"],
  ["/\\evil.example"],
  ["/\t/evil.example"],
  ["/.//evil.example"],
  ["/app/..//evil.example"],
  ["javascript:alert(1)"],
])("goes home instead of to %j", (value) => {
  expect(nextPath(value)).toBe("/app");
});
