import { paperSlugs } from "@/data/papers";
import { GUIDE_SERIES, hasTag } from "@/lib/guides";
import type { UnifiedPost } from "@/lib/posts";

/** The one address search engines should know; www redirects here. */
export const SITE_ORIGIN = "https://ttqteo.dev";

/**
 * The public pages with a fixed address. /admin, /oauth and the test pages stay
 * out, and so do single tag pages: they only repeat links that are listed here.
 */
const STATIC_PATHS = [
  "/",
  "/about",
  "/projects",
  "/research",
  "/blog",
  "/series",
  "/tags",
  "/lab",
  "/mindmap",
  ...paperSlugs.map((slug) => `/research/${slug}`),
];

export type SitemapEntry = { url: string; lastModified?: string };

const encodeSlug = (slug: string) => slug.split("/").map(encodeURIComponent).join("/");

function postEntry(path: string, post: UnifiedPost): SitemapEntry {
  const url = `${SITE_ORIGIN}${path}/${encodeSlug(post.slug)}`;
  const updated = new Date(post.updatedAt);
  return Number.isNaN(updated.getTime())
    ? { url }
    : { url, lastModified: updated.toISOString() };
}

/**
 * Every address in sitemap.xml. A post is listed once, where it is served: an
 * article under /blog, a chapter under the first series it is tagged with,
 * which is where /blog/<slug> redirects. A chapter with no series has no page,
 * and a series with no chapters has nothing to read yet, so both are left out.
 */
export function sitemapEntries(posts: UnifiedPost[]): SitemapEntry[] {
  const live = posts.filter((p) => p.isPublished && !p.deletedAt);
  const chapters = live.filter((p) => p.type === "guide");

  return [
    ...STATIC_PATHS.map((path) => ({ url: `${SITE_ORIGIN}${path}` })),
    ...GUIDE_SERIES.filter((s) => chapters.some((c) => hasTag(c, s.tag))).map((s) => ({
      url: `${SITE_ORIGIN}/series/${s.tag}`,
    })),
    ...live.flatMap((post) => {
      if (post.type === "article") return [postEntry("/blog", post)];
      const series = GUIDE_SERIES.find((s) => hasTag(post, s.tag));
      return series ? [postEntry(`/series/${series.tag}`, post)] : [];
    }),
  ];
}
