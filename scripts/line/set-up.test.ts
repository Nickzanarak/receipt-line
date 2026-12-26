import { afterAll, beforeEach, expect, test } from "vitest";
import { createLineApi } from "../../src/channels/line/api";
import { setUpLine } from "./set-up";
import { STAND_IN_CHANNEL, startLine } from "./stand-in";

const line = await startLine(0);
afterAll(line.stop);
const { state } = line.messaging;
const api = createLineApi({ ...STAND_IN_CHANNEL, apiUrl: line.url, dataUrl: line.url });
const run = (site = "https://receipts.example") =>
  setUpLine(api, { site, picture: new Uint8Array([1]), webAddress: "https://liff.line.me/1-a" });
beforeEach(() => Object.assign(state, { webhook: null, webhookActive: true, webhookAnswers: 200 }));

test("sets the address and the menu, and finds nothing left to do", async () => {
  expect(await run()).toEqual([]);
  expect(state.webhook).toBe("https://receipts.example/api/line/webhook");
  expect(state.defaultMenu).not.toBeNull();
});

test("tells what the owner still has to switch on", async () => {
  state.webhookActive = false;
  expect((await run()).join()).toContain("Use webhook");
});

test("tells when our site does not answer LINE", async () => {
  state.webhookAnswers = 503;
  expect((await run()).join()).toContain("503");
});

test("only takes the address of a site", async () => {
  await expect(run("http://receipts.example")).rejects.toThrow("https://");
  await expect(run("receipts")).rejects.toThrow("https://");
});
