import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabasePostFull, UnifiedPost } from "@/lib/posts";

const posts = vi.hoisted(() => ({
  bySlug: vi.fn<(slug: string) => Promise<SupabasePostFull | null>>(),
  published: vi.fn<() => Promise<UnifiedPost[]>>(),
}));

vi.mock("@/lib/posts", () => ({
  getPublishedSupabasePostBySlug: (slug: string) => posts.bySlug(slug),
  getPublishedSupabasePosts: () => posts.published(),
  getPublishedPosts: () => posts.published(),
}));
vi.mock("@/lib/markdown", () => ({
  getAllBlogStaticPaths: async () => [],
  getBlogForSlug: async () => null,
  getBlogReadMinutes: async () => null,
  getBlogTocs: async () => [],
}));
// The reader shell, stubbed: these tests ask which of the two the page draws.
vi.mock("@/components/reader-article", () => ({
  ReaderArticle: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div data-testid="reader-shell">
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
// Stands in for the counter of /admin/stats, to show which post it was given.
vi.mock("@/components/view-tracker", () => ({
  ViewTracker: ({ slug }: { slug: string }) => <i data-view-of={slug} />,
}));
vi.mock("@/components/post-body", () => ({
  PostBody: ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />,
}));
vi.mock("@/components/series-list", () => ({ SeriesList: () => null }));
vi.mock("@/app/blog/components/blog-index", async () => {
  const { FeaturedPost } = await import("@/app/blog/components/featured-post");
  const { pickFeatured } = await import("@/lib/index-entries");
  return {
    BlogIndex: ({ rows }: { rows: Parameters<typeof pickFeatured>[0] }) => {
      const { featured } = pickFeatured(rows, null);
      return featured ? <FeaturedPost post={featured} /> : null;
    },
  };
});
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import BlogPage from "@/app/blog/[...slug]/page";
import BlogIndexPage from "@/app/blog/page";
import { HTML_POST_SANDBOX } from "@/lib/html-post";

const CONTENT = "<!doctype html><h1>Inside the page</h1><p>secret words of the page</p>";

function full(over: Partial<SupabasePostFull> = {}): SupabasePostFull {
  return {
    id: "p1",
    slug: "2026/12/27/hash",
    title: "Vòng hash",
    description: "About it",
    content: CONTENT,
    isPublished: true,
    type: "article",
    createdAt: "2026-12-27T09:00:00.000Z",
    updatedAt: "2026-12-27T09:00:00.000Z",
    tags: null,
    guideSection: null,
    guideOrder: null,
    format: "html",
    ...over,
  };
}

const unified = (over: Partial<UnifiedPost> = {}): UnifiedPost => ({
  id: "p1",
  slug: "2026/12/27/hash",
  title: "Vòng hash",
  description: "About it",
  type: "article",
  isPublished: true,
  source: "supabase",
  createdAt: "2026-12-27T09:00:00.000Z",
  updatedAt: "2026-12-27T09:00:00.000Z",
  format: "html",
  ...over,
});

const page = () => BlogPage({ params: Promise.resolve({ slug: ["2026", "12", "27", "hash"] }) });

beforeEach(() => {
  posts.bySlug.mockReset();
  posts.published.mockReset();
});

describe("/blog/<slug> of an HTML post", () => {
  it("draws the frame of the raw address and none of the reader shell", async () => {
    posts.bySlug.mockResolvedValue(full());
    const { container } = render(await page());

    const frame = container.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("/raw/2026/12/27/hash");
    expect(frame.getAttribute("title")).toBe("Vòng hash");
    expect(frame.getAttribute("sandbox")).toBe(HTML_POST_SANDBOX);
    expect(screen.queryByTestId("reader-shell")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("counts a view of the post", async () => {
    posts.bySlug.mockResolvedValue(full());
    const { container } = render(await page());
    expect(container.querySelector('[data-view-of="2026/12/27/hash"]')).not.toBeNull();
  });

  it("keeps the post's HTML out of the page", async () => {
    posts.bySlug.mockResolvedValue(full());
    const element = await page();
    expect(JSON.stringify(element)).not.toContain("secret words");
    const { container } = render(element);
    expect(container.innerHTML).not.toContain("secret words");
  });

  it("is a 404 for a post that is not published", async () => {
    posts.bySlug.mockResolvedValue(null);
    await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders a normal post as before", async () => {
    posts.bySlug.mockResolvedValue(full({ format: "normal", content: "<p>Normal body</p>" }));
    const { container } = render(await page());
    expect(screen.getByTestId("reader-shell")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Vòng hash" })).toBeInTheDocument();
    expect(screen.getByText("Normal body")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });
});

describe("/blog with a featured post", () => {
  it("shows no read time for an HTML post", async () => {
    posts.published.mockResolvedValue([unified()]);
    posts.bySlug.mockResolvedValue(full());
    render(await BlogIndexPage());
    expect(screen.getByText("About it")).toBeInTheDocument();
    expect(screen.queryByText(/min read/)).toBeNull();
  });

  it("still shows one for a normal post", async () => {
    posts.published.mockResolvedValue([unified({ format: "normal" })]);
    posts.bySlug.mockResolvedValue(full({ format: "normal" }));
    render(await BlogIndexPage());
    expect(screen.getByText("1 min read")).toBeInTheDocument();
  });
});
