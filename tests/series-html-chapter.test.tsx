import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabasePostFull } from "@/lib/posts";

const bySlug = vi.hoisted(() => vi.fn<(slug: string) => Promise<SupabasePostFull | null>>());

vi.mock("@/lib/posts", () => ({
  getPublishedSupabasePostBySlug: (slug: string) => bySlug(slug),
  getPublishedSupabasePosts: async () => [],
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
vi.mock("@/components/post-body", () => ({
  PostBody: ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import GuideChapterPage from "@/app/series/[topic]/[...slug]/page";
import { HTML_POST_SANDBOX } from "@/lib/html-post";

function chapter(over: Partial<SupabasePostFull> = {}): SupabasePostFull {
  return {
    id: "p1",
    slug: "2026/12/28/bien-java",
    title: "Biến Java",
    description: "About it",
    content: "<!doctype html><h1>Inside the page</h1><p>secret words of the page</p>",
    isPublished: true,
    type: "guide",
    createdAt: "2026-12-28T09:00:00.000Z",
    updatedAt: "2026-12-28T09:00:00.000Z",
    tags: "java-core",
    guideSection: "internals",
    guideOrder: 3,
    format: "html",
    ...over,
  };
}

const page = (topic = "java-core") =>
  GuideChapterPage({ params: Promise.resolve({ topic, slug: ["2026", "12", "28", "bien-java"] }) });

beforeEach(() => {
  bySlug.mockReset();
});

describe("/series/<topic>/<slug> of an HTML post", () => {
  it("draws the frame of the raw address and none of the reader shell", async () => {
    bySlug.mockResolvedValue(chapter());
    const { container } = render(await page());

    const frame = container.querySelector("iframe")!;
    expect(frame.getAttribute("src")).toBe("/raw/2026/12/28/bien-java");
    expect(frame.getAttribute("title")).toBe("Biến Java");
    expect(frame.getAttribute("sandbox")).toBe(HTML_POST_SANDBOX);
    expect(screen.queryByTestId("reader-shell")).toBeNull();
  });

  it("keeps the post's HTML out of the page, where its script would run as the site", async () => {
    bySlug.mockResolvedValue(chapter());
    const element = await page();
    expect(JSON.stringify(element)).not.toContain("secret words");
    expect(render(element).container.innerHTML).not.toContain("secret words");
  });

  it("is a 404 under a series it is not tagged with", async () => {
    bySlug.mockResolvedValue(chapter());
    await expect(page("system-design")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders a normal chapter as before", async () => {
    bySlug.mockResolvedValue(chapter({ format: "normal", content: "<p>Normal body</p>" }));
    const { container } = render(await page());
    expect(screen.getByTestId("reader-shell")).toBeInTheDocument();
    expect(screen.getByText("Normal body")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });
});
