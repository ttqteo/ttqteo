import { SITE_ORIGIN } from "@/lib/sitemap-entries";
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
