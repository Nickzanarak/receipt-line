import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { POLICY_VERSIONS } from "./src/accounts/policies";
import { securityHeaders } from "./src/lib/security-headers";
import { missingForCustomers, site } from "./src/site/site";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  headers: async () => securityHeaders(process.env.NODE_ENV === "development"),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function config(phase: string): NextConfig {
  const missing = site.isLive && phase === PHASE_PRODUCTION_BUILD ? missingForCustomers(site, POLICY_VERSIONS) : [];
  if (missing.length > 0) throw new Error(`Not ready for customers. Missing: ${missing.join(", ")}`);
  return nextConfig;
}
