import { expect, test } from "vitest";
import { addressFor } from "@/components/download-ready";

test("inside LINE a download opens in the browser outside, and nowhere else", () => {
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  expect(addressFor(`${safari} Safari Line/14.19.0`, "/api/export?ticket=x")).toBe("/api/export?ticket=x&openExternalBrowser=1");
  expect(addressFor(safari, "/api/export?ticket=x")).toBe("/api/export?ticket=x");
});
