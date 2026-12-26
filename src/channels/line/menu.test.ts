import { afterAll, expect, test } from "vitest";
import { createLineApi } from "@/channels/line/api";
import { installMenu } from "@/channels/line/menu";
import { STAND_IN_CHANNEL, startLine } from "../../../scripts/line/stand-in";

const line = await startLine(0);
afterAll(line.stop);
const api = createLineApi({ ...STAND_IN_CHANNEL, apiUrl: line.url, dataUrl: line.url });
const picture = new Uint8Array([1, 2, 3]);
const { state } = line.messaging;

test("a new menu takes the place of ours, and leaves those of others alone", async () => {
  state.richMenus.set("theirs", { menu: { name: "made in the manager" } });
  await installMenu(api, picture, "https://liff.line.me/1-a");
  const first = state.defaultMenu!;
  expect([...state.richMenus.get(first)!.image!]).toEqual([1, 2, 3]);
  await installMenu(api, picture, "https://liff.line.me/1-a");
  expect(state.defaultMenu).not.toBe(first);
  expect([...state.richMenus.keys()].sort()).toEqual([state.defaultMenu!, "theirs"].sort());
});

test("a refused picture leaves the old menu in place", async () => {
  const before = state.defaultMenu;
  const count = state.richMenus.size;
  const failing: typeof api = { ...api, data: async () => new Response(null, { status: 400 }) };
  await expect(installMenu(failing, picture, "https://liff.line.me/1-a")).rejects.toThrow("status 400");
  expect(state.defaultMenu).toBe(before);
  expect(state.richMenus.size).toBe(count);
});
