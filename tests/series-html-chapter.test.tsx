import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabasePostFull, UnifiedPost } from "@/lib/posts";

const { bySlug, published } = vi.hoisted(() => ({
  bySlug: vi.fn<(slug: string) => Promise<SupabasePostFull | null>>(),
  published: vi.fn<() => Promise<UnifiedPost[]>>(),
}));

vi.mock("@/lib/posts", () => ({
  getPublishedSupabasePostBySlug: (slug: string) => bySlug(slug),
  getPublishedSupabasePosts: () => published(),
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

/** The same chapter as the list of the series has it, or another one. */
const listed = (slug: string, title: string, guideSection: string, guideOrder: number): UnifiedPost => ({
  id: slug,
  slug,
  title,
  type: "guide",
  isPublished: true,
  source: "supabase",
  createdAt: "2026-12-28T09:00:00.000Z",
  updatedAt: "2026-12-28T09:00:00.000Z",
  tags: "java-core",
  guideSection,
  guideOrder,
});
const self = listed("2026/12/28/bien-java", "Biến Java", "internals", 3);

const page = (topic = "java-core") =>
  GuideChapterPage({ params: Promise.resolve({ topic, slug: ["2026", "12", "28", "bien-java"] }) });

beforeEach(() => {
  bySlug.mockReset();
  published.mockReset();
  published.mockResolvedValue([self]);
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

  it("counts a view of the chapter", async () => {
    bySlug.mockResolvedValue(chapter());
    const { container } = render(await page());
    expect(container.querySelector('[data-view-of="2026/12/28/bien-java"]')).not.toBeNull();
  });

  it("keeps the post's HTML out of the page, where its script would run as the site", async () => {
    bySlug.mockResolvedValue(chapter());
    const element = await page();
    // What the browser is sent: every prop of the tree. The component of an
    // element is left out, because next/link's holds a reference to itself.
    const sent = JSON.stringify(element, (key, value) =>
      key === "type" && typeof value !== "string" ? undefined : value,
    );
    expect(sent).toContain("/raw/2026/12/28/bien-java");
    expect(sent).not.toContain("secret words");
    expect(render(element).container.innerHTML).not.toContain("secret words");
  });

  it("links to the series and to the chapters before and after it, outside the frame", async () => {
    bySlug.mockResolvedValue(chapter());
    published.mockResolvedValue([
      listed("oop", "Phần 3", "oop-data", 3),
      self,
      listed("memory", "Phần 2", "internals", 2),
    ]);
    render(await page());

    const links = within(screen.getByRole("navigation", { name: "Chapters" })).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["← Phần 2", "/series/java-core/memory"],
      ["Java Core", "/series/java-core"],
      ["Phần 3 →", "/series/java-core/oop"],
    ]);
    // A long title is cut on a phone, and the arrow after it must not go with it.
    expect(screen.getByText("Phần 3")).toHaveClass("truncate");
    expect(screen.getByText("→")).not.toHaveClass("truncate");
  });

  it("links to the series alone when it is the only chapter", async () => {
    bySlug.mockResolvedValue(chapter());
    render(await page());
    const links = within(screen.getByRole("navigation", { name: "Chapters" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/series/java-core"]);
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
