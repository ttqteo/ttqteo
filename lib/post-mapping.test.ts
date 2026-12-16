import { describe, expect, it } from "vitest";
import { toUnifiedMdxPost } from "@/lib/post-mapping";
import type { BlogMdxFrontmatter } from "@/lib/markdown";

function blog(
  overrides: Partial<BlogMdxFrontmatter> & { slug?: string } = {},
): BlogMdxFrontmatter & { slug: string } {
  return {
    slug: "hello",
    title: "Hello",
    description: "một mô tả",
    date: "2026-01-04",
    authors: [],
    cover: "",
    isPublished: true,
    tags: "",
    ...overrides,
  };
}

describe("toUnifiedMdxPost", () => {
  it("carries the frontmatter description into the listing", () => {
    expect(toUnifiedMdxPost(blog()).description).toBe("một mô tả");
  });

  it("treats a blank description as absent", () => {
    expect(toUnifiedMdxPost(blog({ description: "" })).description).toBeUndefined();
    expect(toUnifiedMdxPost(blog({ description: "   " })).description).toBeUndefined();
  });

  it("uses the declared `updated` date as updatedAt", () => {
    const post = toUnifiedMdxPost(blog({ updated: "2026-02-13" }));
    expect(post.updatedAt).toBe("2026-02-13T00:00:00.000Z");
  });

  // A bare date is a calendar day, not an instant. Read as local midnight it
  // would shift to the day before on a machine east of UTC (the day the lists
  // show, since they read timestamps in UTC), and `2025-01-01` would land in
  // the year before. These cases fail on such a machine if it regresses.
  it("turns a bare date into UTC midnight of those digits", () => {
    expect(toUnifiedMdxPost(blog({ date: "2026-01-04" })).createdAt).toBe(
      "2026-01-04T00:00:00.000Z",
    );
  });

  it("reads the legacy day-month-year date the same way", () => {
    expect(toUnifiedMdxPost(blog({ date: "04-01-2026" })).createdAt).toBe(
      "2026-01-04T00:00:00.000Z",
    );
  });

  it("keeps a post dated 1 January in its own year", () => {
    expect(toUnifiedMdxPost(blog({ date: "2025-01-01" })).createdAt.startsWith("2025-01-01")).toBe(
      true,
    );
  });

  it("keeps a date that carries a time as the instant it names", () => {
    const post = toUnifiedMdxPost(
      blog({ date: "2026-01-04T10:30:00Z", updated: "2026-02-13T08:00:00Z" }),
    );
    expect(post.createdAt).toBe("2026-01-04T10:30:00.000Z");
    expect(post.updatedAt).toBe("2026-02-13T08:00:00.000Z");
  });

  it("reports no edit at all when `updated` is absent", () => {
    // A git commit date would mark every post as edited forever, because
    // reformatting or flipping `isPublished` also touches the file.
    const post = toUnifiedMdxPost(blog());
    expect(post.updatedAt).toBe(post.createdAt);
  });

  it("ignores a blank `updated` field", () => {
    const post = toUnifiedMdxPost(blog({ updated: "  " }));
    expect(post.updatedAt).toBe(post.createdAt);
  });

  it("keeps a guide, and reads everything else back as an article", () => {
    expect(toUnifiedMdxPost(blog({ type: "guide" })).type).toBe("guide");
    expect(toUnifiedMdxPost(blog({ type: "article" })).type).toBe("article");
    // The values written before the types were collapsed. Existing frontmatter
    // is never rewritten, so they have to keep resolving.
    for (const legacy of ["post", "reading", "paper", "note"] as const) {
      expect(toUnifiedMdxPost(blog({ type: legacy })).type, legacy).toBe("article");
    }
    expect(
      toUnifiedMdxPost(blog({ type: "nonsense" as never })).type,
    ).toBe("article");
  });

  it("marks the row as coming from MDX", () => {
    const post = toUnifiedMdxPost(blog({ slug: "2026/01/04/x" }));
    expect(post.source).toBe("mdx");
    expect(post.slug).toBe("2026/01/04/x");
    expect(post.id).toBe("mdx-2026/01/04/x");
  });
});
