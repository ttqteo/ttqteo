import { describe, expect, it } from "vitest";
import { countPosts, pickFeatured, toPostRow, type PostRow } from "@/lib/index-entries";
import type { UnifiedPost } from "@/lib/posts";

function post(overrides: Partial<UnifiedPost> & { id: string }): UnifiedPost {
  return {
    slug: `slug-${overrides.id}`,
    title: `Post ${overrides.id}`,
    type: "article",
    isPublished: true,
    source: "mdx",
    createdAt: "2026-01-04T00:00:00.000Z",
    updatedAt: "2026-01-04T00:00:00.000Z",
    tags: "",
    ...overrides,
  };
}

function row(overrides: Partial<PostRow> & { title: string }): PostRow {
  return {
    date: "4 Jan 2026",
    year: 2026,
    createdAt: "2026-01-04T00:00:00.000Z",
    href: `/blog/${overrides.title}`,
    tags: [],
    ...overrides,
  };
}

describe("toPostRow", () => {
  it("shows home's date format and gives the UTC year of that date", () => {
    const result = toPostRow(post({ id: "1" }));
    expect(result.date).toBe("4 Jan 2026");
    expect(result.year).toBe(2026);
    expect(result.createdAt).toBe("2026-01-04T00:00:00.000Z");
  });

  it("reads the year in UTC, the way the date is read", () => {
    const result = toPostRow(post({ id: "1", createdAt: "2025-12-31T23:30:00.000Z" }));
    expect(result.date).toBe("31 Dec 2025");
    expect(result.year).toBe(2025);
  });

  it("links a post to /blog and a guide chapter to its series", () => {
    expect(toPostRow(post({ id: "1", slug: "hello" })).href).toBe("/blog/hello");
    expect(
      toPostRow(post({ id: "2", slug: "jvm", type: "guide", tags: "java-core" })).href,
    ).toBe("/series/java-core/jvm");
  });

  it("normalises the tag string into lowercase tags", () => {
    expect(toPostRow(post({ id: "1", tags: " AWS, fcj " })).tags).toEqual(["aws", "fcj"]);
  });

  it("carries the title and the description, and leaves the description off when there is none", () => {
    const described = toPostRow(post({ id: "1", title: "Hello", description: "A first post." }));
    expect(described.title).toBe("Hello");
    expect(described.description).toBe("A first post.");
    expect(toPostRow(post({ id: "2" })).description).toBeUndefined();
  });

  it("has no read time until a page sets one", () => {
    expect(toPostRow(post({ id: "1" })).readMinutes).toBeUndefined();
  });
});

describe("countPosts", () => {
  it("counts in the plural, and says `1 post` for one", () => {
    expect(countPosts(5)).toBe("5 posts");
    expect(countPosts(1)).toBe("1 post");
    expect(countPosts(0)).toBe("0 posts");
  });
});

describe("pickFeatured", () => {
  const older = row({ title: "older", createdAt: "2025-03-01T00:00:00.000Z" });
  const newest = row({ title: "newest", createdAt: "2026-06-01T00:00:00.000Z" });
  const middle = row({ title: "middle", createdAt: "2025-09-01T00:00:00.000Z" });

  it("picks the row with the latest createdAt even when it is not first", () => {
    const { featured } = pickFeatured([older, newest, middle], null);
    expect(featured).toBe(newest);
  });

  it("leaves the featured row out of the rest and keeps the input order", () => {
    const { rest } = pickFeatured([older, newest, middle], null);
    expect(rest).toEqual([older, middle]);
  });

  it("features nothing and returns every row while a tag is active", () => {
    const rows = [older, newest, middle];
    const result = pickFeatured(rows, "aws");
    expect(result.featured).toBeNull();
    expect(result.rest).toEqual(rows);
  });

  it("returns null and no rows for an empty list", () => {
    expect(pickFeatured([], null)).toEqual({ featured: null, rest: [] });
    expect(pickFeatured([], "aws")).toEqual({ featured: null, rest: [] });
  });

  it("takes the first of two rows created at the same moment", () => {
    const a = row({ title: "a", createdAt: "2026-01-01T00:00:00.000Z" });
    const b = row({ title: "b", createdAt: "2026-01-01T00:00:00.000Z" });
    const { featured, rest } = pickFeatured([a, b], null);
    expect(featured).toBe(a);
    expect(rest).toEqual([b]);
  });
});
