import { expect, test } from "vitest";
import { readerFrom, webLink } from "@/chat/run";
import { ctx } from "../../tests/helpers/bill-reader";

test.each([
  ["no settings at all", {}],
  ["no key", { BILL_MODEL: "gpt-6-luna", BILL_EFFORT: "none" }],
  ["a model whose price we do not know", { BILL_MODEL: "gpt-9", BILL_EFFORT: "none", OPENAI_API_KEY: "k" }],
])("with %s the bills wait, as in any other outage", async (_, env) => {
  expect(await readerFrom(env)(new Uint8Array([0xff]), ctx)).toMatchObject({
    ok: false,
    reason: "ai_unavailable",
    usage: null,
  });
});

test("a link from the chat opens inside LINE, or on this computer without LINE", () => {
  expect(webLink({ NEXT_PUBLIC_LIFF_ID: "1-a" })("/app?month=2026-12")).toBe(
    "https://liff.line.me/1-a?next=%2Fapp%3Fmonth%3D2026-12",
  );
  expect(webLink({ NODE_ENV: "development" })("/app")).toBe("http://localhost:3000/line?next=%2Fapp");
});
