import type { MetadataRoute } from "next";
import { type Site, site } from "@/site/site";

/** Nobody should find the test site and take it for the service. */
export const robotsFor = (site: Pick<Site, "address">): MetadataRoute.Robots => {
  if (!site.address) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/api/", "/login", "/line", "/sign-up", "/waiting"] },
    sitemap: `${site.address}/sitemap.xml`,
  };
};

export default function robots(): MetadataRoute.Robots {
  return robotsFor(site);
}
