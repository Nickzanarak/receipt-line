import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { afterEach, describe, expect, test, vi } from "vitest";
import robots, { robotsFor } from "@/app/robots";
import { missingForCustomers, type Site, siteFrom } from "@/site/site";

const LIVE = { SITE_ADDRESS: "https://example.co", LINE_BOT_BASIC_ID: "@abc1234" };
const complete: Site = {
  ...siteFrom(LIVE),
  nameIsFinal: true,
  operator: "มาลี มีสุข",
  contact: "hello@example.co",
};
const FINAL = { privacy: "2027-01-15", terms: "2027-01-15" };

test("without an address it is the test site, with the test bot", () => {
  expect(siteFrom({})).toMatchObject({ isLive: false, address: null, lineId: "@435apwrk" });
});

test("with an address it is for customers, and never leads to the test bot", () => {
  expect(siteFrom(LIVE)).toMatchObject({ isLive: true, address: "https://example.co", lineId: "@abc1234" });
  expect(siteFrom({ SITE_ADDRESS: "https://example.co" }).lineId).toBeNull();
  expect(siteFrom({ ...LIVE, SITE_ADDRESS: "https://example.co/" }).address).toBe("https://example.co");
});

test.each(["example.co", "http://example.co", "https://example.co/th", "https://receipt-line-lake.vercel.app"])(
  "%s is no address for customers",
  (address) => {
    expect(() => siteFrom({ SITE_ADDRESS: address })).toThrow("SITE_ADDRESS");
  },
);

test("says all that is missing before customers may come", () => {
  expect(missingForCustomers(complete, FINAL)).toEqual([]);
  const bare: Site = { ...complete, nameIsFinal: false, operator: null, contact: null, lineId: null };
  expect(missingForCustomers(bare, { privacy: "draft-2", terms: "draft-2" })).toHaveLength(6);
  expect(missingForCustomers({ ...complete, ...siteFrom({}) }, FINAL)).toContain("SITE_ADDRESS");
  expect(missingForCustomers(complete, { ...FINAL, terms: "draft-2" })).toEqual([expect.stringContaining("terms")]);
});

test.each<[string, Partial<Site>, Partial<typeof FINAL>]>([
  ["the test bot", { lineId: siteFrom({}).lineId }, {}],
  ["the ID of a bot without its @", { lineId: "abc1234" }, {}],
  ["a blank name", { operator: " " }, {}],
  ["a contact that is no email address", { contact: "รอใส่" }, {}],
  ["a version that is no date", {}, { terms: "Draft-3" }],
  ["an empty version", {}, { privacy: "" }],
])("%s is as good as missing", (_, change, versions) => {
  expect(missingForCustomers({ ...complete, ...change }, { ...FINAL, ...versions })).toHaveLength(1);
});

describe("next build", () => {
  const build = async (env: Record<string, string>) => {
    vi.resetModules();
    vi.stubEnv("SITE_ADDRESS", undefined);
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const { default: config } = await import("../../next.config");
    return () => config(PHASE_PRODUCTION_BUILD);
  };
  afterEach(() => vi.unstubAllEnvs());

  test("makes the test site", async () => {
    expect(await build({})).not.toThrow();
    expect(await build({ VERCEL_CONFIG: "vercel.json" })).not.toThrow();
  });

  test("stops for customers while the texts are drafts, and when the address was forgotten", async () => {
    expect(await build({ SITE_ADDRESS: "https://example.co" })).toThrow("Not ready for customers");
    // What ci.yml says for the branch `production`.
    expect(await build({ VERCEL_CONFIG: "vercel.live.json" })).toThrow("Missing: SITE_ADDRESS");
  });
});

test("search engines find the live site only, and nothing of its customers", () => {
  expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  const live = robotsFor(siteFrom(LIVE));
  expect(live.sitemap).toBe("https://example.co/sitemap.xml");
  expect(live.rules).toMatchObject({ allow: "/", disallow: expect.arrayContaining(["/app", "/api/"]) });
});
