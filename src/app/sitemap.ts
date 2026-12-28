import type { MetadataRoute } from "next";
import { site } from "@/site/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return site.address ? ["", "/how", "/contact", "/privacy", "/terms"].map((path) => ({ url: site.address + path })) : [];
}
