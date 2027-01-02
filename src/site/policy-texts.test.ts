import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { POLICY_VERSIONS } from "@/accounts/policies";
import PrivacyPage from "@/app/(site)/privacy/page";
import TermsPage from "@/app/(site)/terms/page";

/**
 * What people read under each version. When a text changes, this fails until it
 * has a new version in src/accounts/policies.ts: add a line, never change one
 * that was online, because people have accepted it.
 */
const TEXTS: Record<string, string> = {
  "privacy draft-3": "03d8c7537e30d3d7",
  "privacy draft-4": "b7c94e0063eb847f",
  "terms draft-2": "28832e5873e034aa",
};

test.each([
  ["privacy", PrivacyPage],
  ["terms", TermsPage],
] as const)("the text of %s is the one that belongs to its version", (document, Page) => {
  const words = renderToStaticMarkup(createElement(Page)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  expect(words.length).toBeGreaterThan(1000);
  expect(createHash("sha256").update(words).digest("hex").slice(0, 16)).toBe(TEXTS[`${document} ${POLICY_VERSIONS[document]}`]);
});
