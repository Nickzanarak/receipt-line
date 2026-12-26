import { expect, test, vi } from "vitest";
import { LineRefused } from "@/auth/line";
import { logError } from "@/lib/log";

const logged = (error: unknown) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  logError("login failed", error);
  const [line] = log.mock.calls;
  log.mockRestore();
  return line;
};

test("says what kind of error it was, also after the build has shortened our class names", () => {
  // A wrong channel secret and a code that is too old need different repairs.
  expect(logged(new LineRefused("LINE answered", "status 401"))).toEqual(["login failed", "LineRefused", "status 401"]);
  expect(logged(new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }))).toEqual([
    "login failed",
    "TypeError",
    "ECONNREFUSED",
  ]);
  expect(LineRefused.toString()).toContain('"LineRefused"');
});

test("never repeats the message, which can hold what a customer typed", () => {
  expect(JSON.stringify(logged(new Error("มาลี มีสุข")))).not.toContain("มาลี");
  expect(JSON.stringify(logged("มาลี มีสุข"))).not.toContain("มาลี");
});
