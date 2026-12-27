import { afterEach, expect, test, vi } from "vitest";
import { signed } from "@/auth/signed";
import { billFiles } from "@/storage/bill-files";
import { GET, PUT } from "@/app/api/local-files/[token]/route";

const files = billFiles({ NODE_ENV: "test" });
const PATH = "test-of-local-files/1.pdf";
const PDF = new TextEncoder().encode("%PDF-1.4");
const at = (link: string) => ({ params: Promise.resolve({ token: link.split("/").at(-1)! }) });
const get = (link: string) => GET(new Request("http://localhost"), at(link));
const put = (link: string, body: Uint8Array<ArrayBuffer>) =>
  PUT(new Request("http://localhost", { method: "PUT", body }), at(link));
afterEach(async () => {
  vi.unstubAllEnvs();
  await files.remove([PATH]);
});

test("on this computer a file can be sent and looked at with the right address", async () => {
  expect((await put(await files.uploadLink(PATH), PDF)).status).toBe(200);
  const response = await get(await files.link(PATH, 300));
  expect(response.headers.get("content-type")).toBe("application/pdf");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF);
});

test("an address for looking cannot write, nor the other way round", async () => {
  await files.put(PATH, PDF, "application/pdf");
  expect((await put(await files.link(PATH, 300), PDF)).status).toBe(404);
  expect((await get(await files.uploadLink(PATH))).status).toBe(404);
});

test("an old address, a made-up one and one for something else open nothing", async () => {
  await files.put(PATH, PDF, "application/pdf");
  expect((await get(await files.link(PATH, -1))).status).toBe(404);
  expect((await get("/api/local-files/x")).status).toBe(404);
  expect((await get(await signed("session", { path: PATH, may: "read" }, 60))).status).toBe(404);
});

test("on a server there are no such addresses", async () => {
  const link = await files.link(PATH, 300);
  await files.put(PATH, PDF, "application/pdf");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SESSION_SECRET", "only for this computer".padEnd(32, "."));
  expect((await get(link)).status).toBe(404);
  expect((await put(link, PDF)).status).toBe(404);
});
