import { getPublishedPosts } from "@/lib/posts";
import { sitemapEntries } from "@/lib/sitemap-entries";
import type { MetadataRoute } from "next";

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return sitemapEntries(await getPublishedPosts());
}
