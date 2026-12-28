import { expect, test } from "vitest";
import { securityHeaders } from "@/lib/security-headers";

/** What the last matching rule sends for this address, as Next.js applies them. */
const sentFor = (path: string, isDev = false) => {
  const sent = new Map<string, string>();
  for (const { source, headers } of securityHeaders(isDev)) {
    if (new RegExp(`^${source.replace("/:path*", "(/.*)?")}$`).test(path)) for (const { key, value } of headers) sent.set(key, value);
  }
  return sent;
};
const rule = (path: string, name: string, isDev?: boolean) =>
  sentFor(path, isDev).get("Content-Security-Policy")!.split("; ").find((part) => part.startsWith(`${name} `));

test("no page can be shown inside another site, and none says where its visitor came from", () => {
  for (const path of ["/", "/line", "/app/entries/123", "/api/export"]) {
    const sent = sentFor(path);
    expect(rule(path, "frame-ancestors"), path).toBe("frame-ancestors 'none'");
    expect(rule(path, "form-action"), path).toBe("form-action 'self'");
    expect(sent.get("X-Content-Type-Options")).toBe("nosniff");
    expect(sent.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  }
});

test("scripts and data come from us, bills also from the storage", () => {
  expect(rule("/app", "script-src")).toBe("script-src 'self' 'unsafe-inline'");
  expect(rule("/app", "default-src")).toBe("default-src 'self'");
  for (const name of ["img-src", "connect-src", "frame-src"]) expect(rule("/app", name)).toContain("https://*.supabase.co");
});

test("only the page inside LINE may load what LINE's own library asks for", () => {
  expect(rule("/line", "script-src")).toBeUndefined();
  expect(rule("/line", "default-src")).toBeUndefined();
  expect(rule("/line-up", "script-src")).toBeDefined();
});

test("only development may evaluate code", () => {
  expect(rule("/app", "script-src", true)).toContain("'unsafe-eval'");
});
