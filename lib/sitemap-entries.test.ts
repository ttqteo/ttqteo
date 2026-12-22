import { describe, expect, it } from "vitest";
import type { UnifiedPost } from "@/lib/posts";
import { sitemapEntries } from "./sitemap-entries";

const ORIGIN = "https://ttqteo.dev";

function post(over: Partial<UnifiedPost> & Pick<UnifiedPost, "slug">): UnifiedPost {
  return {
    id: over.slug,
    title: over.slug,
    type: "article",
    isPublished: true,
    source: "supabase",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-20T09:00:00.000Z",
    ...over,
  };
}

const chapter = (slug: string, tags: string) => post({ slug, type: "guide", tags });

const urls = (posts: UnifiedPost[]) => sitemapEntries(posts).map((e) => e.url);

describe("sitemapEntries", () => {
  it("lists the public pages even when there are no posts", () => {
    expect(urls([])).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/about`,
      `${ORIGIN}/projects`,
      `${ORIGIN}/research`,
      `${ORIGIN}/blog`,
      `${ORIGIN}/series`,
      `${ORIGIN}/tags`,
      `${ORIGIN}/lab`,
      `${ORIGIN}/mindmap`,
      `${ORIGIN}/research/aamas2027-findings`,
    ]);
  });

  it("lists an article under /blog with the date it was last updated", () => {
    expect(sitemapEntries([post({ slug: "2026/11/01/hello" })])).toContainEqual({
      url: `${ORIGIN}/blog/2026/11/01/hello`,
      lastModified: "2026-11-20T09:00:00.000Z",
    });
  });

  it("lists a chapter under its series, never under /blog, along with the hub", () => {
    const result = urls([chapter("caching", "cache, system-design")]);
    expect(result).toContain(`${ORIGIN}/series/system-design/caching`);
    expect(result).toContain(`${ORIGIN}/series/system-design`);
    expect(result).not.toContain(`${ORIGIN}/blog/caching`);
  });

  it("lists a chapter in two series once, at the URL /blog redirects to", () => {
    const result = urls([chapter("jvm", "java-core,system-design")]);
    expect(result.filter((u) => u.endsWith("/jvm"))).toEqual([
      `${ORIGIN}/series/system-design/jvm`,
    ]);
  });

  it("leaves out a series with no chapters and a chapter with no series", () => {
    const result = urls([chapter("lost", "nothing")]);
    expect(result.filter((u) => u.includes("/series/"))).toEqual([]);
    expect(result.some((u) => u.includes("lost"))).toBe(false);
  });

  it("leaves out drafts and posts in the trash", () => {
    const result = urls([
      post({ slug: "draft", isPublished: false }),
      post({ slug: "gone", deletedAt: "2026-11-21T00:00:00.000Z" }),
    ]);
    expect(result.some((u) => /draft|gone/.test(u))).toBe(false);
  });

  it("escapes each part of a slug but keeps the slashes", () => {
    expect(urls([post({ slug: "2026/a&b/đá" })])).toContain(
      `${ORIGIN}/blog/2026/a%26b/%C4%91%C3%A1`,
    );
  });

  it("drops a date it cannot read instead of failing the whole file", () => {
    expect(sitemapEntries([post({ slug: "odd", updatedAt: "soon" })])).toContainEqual({
      url: `${ORIGIN}/blog/odd`,
    });
  });
});
