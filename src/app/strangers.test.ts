import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

// Finds every address and every server action of the site by itself, so that a
// new one cannot be forgotten, and calls it as somebody we do not know.

// Loads the whole site.
vi.setConfig({ testTimeout: 30_000 });
const reached = vi.fn();
const looked = vi.fn();
const touch = (what: string) => () => {
  reached(what);
  throw new Error(`a stranger reached the ${what}`);
};
vi.mock("@/db/client", () => ({ getDb: touch("database") }));
vi.mock("@/storage/bill-files", async (original) => ({ ...(await original<object>()), billFiles: touch("storage") }));
vi.mock("@/chat/run", () => ({ workNow: touch("queue"), remindNow: touch("queue"), readerFrom: touch("AI"), alertNow: touch("alerts"), workSoon: touch("queue") }));
vi.mock("next/cache", () => ({ refresh: touch("cache") }));
vi.mock("next/headers", () => ({
  cookies: async () => {
    looked();
    return { get: () => undefined, set: touch("cookies"), delete: touch("cookies") };
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => {
    throw new Error(`goes to ${to}`);
  },
}));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("CRON_SECRET", "a-secret-of-the-timer");
  reached.mockClear();
  looked.mockClear();
});

const APP = resolve("src/app");
const filesIn = (folder: string) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name));
const files = filesIn(APP);
const nameOf = (file: string) => relative(APP, file).replaceAll("\\", "/");
const load = (file: string) => import(/* @vite-ignore */ file) as Promise<Record<string, unknown>>;

/** How each address answers a stranger. A new one has to be added here, after thinking about it. */
const ANSWERS: Record<string, number> = {
  "GET api/auth/line": 307,
  "GET api/auth/line/callback": 307,
  "POST api/auth/liff": 403,
  "POST api/auth/logout": 403,
  "GET api/cron/remind": 401,
  "GET api/cron/work": 401,
  "GET api/export": 401,
  "GET api/files/[id]": 401,
  "GET api/files/[id]/small": 401,
  "POST api/line/webhook": 401,
  "GET api/local-files/[token]": 404,
  "PUT api/local-files/[token]": 404,
  "POST api/uploads": 403,
  "POST api/uploads/[id]": 403,
};

test("every address refuses a stranger before it reads or writes anything", async () => {
  const answers: Record<string, number> = {};
  for (const file of files.filter((name) => /[\\/]route\.[jt]sx?$/.test(name))) {
    const path = nameOf(file).replace(/\/route\.\w+$/, "");
    for (const [method, run] of Object.entries(await load(file))) {
      if (!/^[A-Z]+$/.test(method)) continue;
      const request = new NextRequest(`https://receipts.example/${path}`, { method, ...(method !== "GET" && { body: "{}" }) });
      const params = Promise.resolve({ id: crypto.randomUUID(), token: "made-up" });
      answers[`${method} ${path}`] = (await (run as (...given: unknown[]) => Promise<Response>)(request, { params })).status;
    }
  }
  expect(answers).toEqual(ANSWERS);
  expect(reached).not.toHaveBeenCalled();
});

test("from our own pages, but without a login, an upload is refused as well", async () => {
  for (const name of ["api/uploads/route.ts", "api/uploads/[id]/route.ts"]) {
    const { POST } = (await load(join(APP, name))) as { POST: (...given: unknown[]) => Promise<Response> };
    const request = new NextRequest("https://receipts.example/api/uploads", { method: "POST", headers: { origin: "https://receipts.example" }, body: "{}" });
    expect((await POST(request, { params: Promise.resolve({ id: crypto.randomUUID() }) })).status).toBe(401);
  }
  expect(reached).not.toHaveBeenCalled();
});

describe("every server action asks who is calling", () => {
  // Anywhere in src, and anywhere in a file. This one names it, too.
  const actions = filesIn(resolve("src")).filter((file) => /(?<!\.test)\.[jt]sx?$/.test(file) && /["']use server["']/.test(readFileSync(file, "utf8")));
  test("and there are some", () => expect(actions.length).toBeGreaterThan(8));

  // Inside a function or a component, the test below could not find and call it.
  test.each(actions.map((file) => [nameOf(file), file]))("%s has nothing but server actions", (_, file) => {
    expect(readFileSync(file, "utf8")).toMatch(/^["']use server["'];/);
  });

  test.each(actions.map((file) => [nameOf(file), file]))("%s", async (_, file) => {
    for (const [name, run] of Object.entries(await load(file))) {
      if (typeof run !== "function") continue;
      looked.mockClear();
      const id = crypto.randomUUID();
      // Whatever it takes: an ID, what the form said last, and the form.
      const given = [[id, { tries: 0 }, new FormData()], [{ tries: 0 }, new FormData()], [id, id, { tries: 0 }]];
      for (const values of given) await Promise.resolve(run(...values)).catch(() => {});
      expect(looked, name).toHaveBeenCalled();
      expect(reached, name).not.toHaveBeenCalled();
    }
  });
});
