import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { isSignedByLine } from "@/channels/line/signature";

const secret = "channel-secret";
const body = '{"events":[],"note":"สวัสดี"}';
const signature = createHmac("sha256", secret).update(body).digest("base64");

test("accepts what LINE signed", () => {
  expect(isSignedByLine(body, signature, secret)).toBe(true);
});

test.each([
  ["no signature", body, null, secret],
  ["an empty signature", body, "", secret],
  ["a signature of another length", body, "abc", secret],
  ["a changed body", `${body} `, signature, secret],
  ["another channel's secret", body, signature, "other-secret"],
  ["letters outside of ASCII", body, "ก".repeat(44), secret],
])("refuses %s", (_, text, given, key) => {
  expect(isSignedByLine(text, given, key)).toBe(false);
});
