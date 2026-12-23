import { paperSlugs } from "@/data/papers";
import { GUIDE_SERIES, hasTag } from "@/lib/guides";
import type { UnifiedPost } from "@/lib/posts";
import type { Metadata } from "next";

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
  "/mindmap",
  ...paperSlugs.map((slug) => `/research/${slug}`),
];

/**
 * Whether search engines may list the writing: /blog, /series and /tags. Off
 * for now. Set to true to bring it back: the pages lose their `noindex` and
 * return to the sitemap. robots.txt must not block them while this is off, or
 * a crawler never gets to read the `noindex`.
 */
export const BLOG_INDEXED: boolean = false;

/** The metadata of the layouts over the writing. */
export const blogMetadata: Metadata = BLOG_INDEXED ? {} : { robots: { index: false, follow: true } };

export type SitemapEntry = { url: string; lastModified?: string };

const encodeSlug = (slug: string) => slug.split("/").map(encodeURIComponent).join("/");

/**
 * The one address of a post, for the sitemap and for the page's canonical link:
 * an article under /blog, a chapter under the first series it is tagged with.
 * `null` for a chapter with no series, which has no page.
 */
export function postPath(
  post: Pick<UnifiedPost, "slug" | "type"> & { tags?: string | null },
): string | null {
  if (post.type === "article") return `/blog/${encodeSlug(post.slug)}`;
  const series = GUIDE_SERIES.find((s) => hasTag({ tags: post.tags ?? undefined }, s.tag));
  return series ? `/series/${series.tag}/${encodeSlug(post.slug)}` : null;
}

function postEntry(path: string, post: UnifiedPost): SitemapEntry {
  const url = `${SITE_ORIGIN}${path}`;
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
export function sitemapEntries(posts: UnifiedPost[], blogIndexed = BLOG_INDEXED): SitemapEntry[] {
  const pages = STATIC_PATHS.map((path) => ({ url: `${SITE_ORIGIN}${path}` }));
  if (!blogIndexed) return pages;

  const live = posts.filter((p) => p.isPublished && !p.deletedAt);
  const chapters = live.filter((p) => p.type === "guide");

  return [
    ...pages,
    { url: `${SITE_ORIGIN}/blog` },
    { url: `${SITE_ORIGIN}/tags` },
    ...GUIDE_SERIES.filter((s) => chapters.some((c) => hasTag(c, s.tag))).map((s) => ({
      url: `${SITE_ORIGIN}/series/${s.tag}`,
    })),
    ...live.flatMap((post) => {
      const path = postPath(post);
      return path ? [postEntry(path, post)] : [];
    }),
  ];
}
