import { beforeEach, describe, expect, it, vi } from "vitest";
import { publications } from "@/data/research";

const getBlogForSlug = vi.hoisted(() => vi.fn());
const getPublishedSupabasePostBySlug = vi.hoisted(() => vi.fn());
vi.mock("@/lib/markdown", () => ({ getBlogForSlug }));
vi.mock("@/lib/posts", () => ({ getPublishedSupabasePostBySlug }));

import { shareCardFor } from "./share-card";
import { shareOpenGraph } from "./share-metadata";

beforeEach(() => {
  getBlogForSlug.mockReset().mockResolvedValue(undefined);
  getPublishedSupabasePostBySlug.mockReset().mockResolvedValue(null);
});

describe("shareCardFor", () => {
  it("gives the home card for the root", async () => {
    expect((await shareCardFor([]))?.title).toBe("ttqteo");
  });

  it("names a paper and its venue, and has nothing for an unknown one", async () => {
    const [paper] = publications;
    expect(await shareCardFor(["research", paper.id])).toEqual({ label: paper.venue, title: paper.title });
    expect(await shareCardFor(["research", "nope"])).toBeNull();
  });

  it("reads a post from its MDX file first, with the day it was written", async () => {
    getBlogForSlug.mockResolvedValue({ frontmatter: { title: "Áp lực thời đại AI", date: "31-05-2025" } });
    expect(await shareCardFor(["blog", "2025_05_31"])).toEqual({
      label: "Blog · 31 May 2025",
      title: "Áp lực thời đại AI",
    });
    expect(getPublishedSupabasePostBySlug).not.toHaveBeenCalled();
  });

  it("falls back to the database, whose slugs can hold slashes", async () => {
    getPublishedSupabasePostBySlug.mockResolvedValue({
      title: "hello 2026", type: "article", createdAt: "2026-01-11T00:00:00Z",
    });
    expect(await shareCardFor(["blog", "2026", "01", "hello"])).toEqual({
      label: "Blog · 11 Jan 2026",
      title: "hello 2026",
    });
    expect(getPublishedSupabasePostBySlug).toHaveBeenCalledWith("2026/01/hello");
  });

  it("names a series, and a chapter with its series", async () => {
    expect(await shareCardFor(["series", "system-design"])).toMatchObject({ label: "Series" });
    getPublishedSupabasePostBySlug.mockResolvedValue({ title: "Caching", type: "guide", tags: "system-design" });
    const hub = await shareCardFor(["series", "system-design"]);
    expect(await shareCardFor(["series", "system-design", "caching"])).toEqual({ label: hub!.title, title: "Caching" });
  });

  it("has nothing for a chapter of another series, a missing post or another path", async () => {
    getPublishedSupabasePostBySlug.mockResolvedValue({ title: "X", type: "guide", tags: "other" });
    expect(await shareCardFor(["series", "system-design", "x"])).toBeNull();
    getPublishedSupabasePostBySlug.mockResolvedValue(null);
    expect(await shareCardFor(["blog", "nope"])).toBeNull();
    expect(await shareCardFor(["series", "nope"])).toBeNull();
    expect(await shareCardFor(["admin"])).toBeNull();
  });
});

describe("shareOpenGraph", () => {
  it("points at the page's own image, and encodes the slug", () => {
    expect(shareOpenGraph(["blog", "a b"]).images).toEqual([
      expect.objectContaining({ url: "/og/blog/a%20b", width: 1200, height: 630 }),
    ]);
    expect(shareOpenGraph([]).images).toEqual([expect.objectContaining({ url: "/og" })]);
  });
});
