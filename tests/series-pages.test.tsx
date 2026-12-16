import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UnifiedPost } from "@/lib/posts";

const getPublishedSupabasePosts = vi.fn<() => Promise<UnifiedPost[]>>();
vi.mock("@/lib/posts", () => ({
  getPublishedSupabasePosts: () => getPublishedSupabasePosts(),
}));

import SeriesIndexPage from "@/app/series/page";
import GuideHubPage from "@/app/series/[topic]/page";

function post(over: Partial<UnifiedPost> & Pick<UnifiedPost, "id" | "slug" | "title">): UnifiedPost {
  return {
    type: "guide",
    isPublished: true,
    source: "supabase",
    createdAt: "2026-11-20T09:00:00.000Z",
    updatedAt: "2026-11-20T09:00:00.000Z",
    tags: "system-design",
    guideSection: "concepts",
    ...over,
  };
}

const caching = post({
  id: "c1",
  slug: "e2e-chapter-caching",
  title: "E2E chapter: caching",
  description: "Why a cache helps and when it hurts.",
  guideOrder: 1,
});
const queues = post({
  id: "c2",
  slug: "e2e-chapter-queues",
  title: "E2E chapter: queues",
  description: "How a queue evens out a burst.",
  guideOrder: 2,
});
const sharding = post({
  id: "c3",
  slug: "e2e-chapter-sharding",
  title: "E2E chapter: sharding",
  guideSection: "technologies",
  guideOrder: 1,
});
const oldNote = post({
  id: "n1",
  slug: "2026/10/20/old-note",
  title: "An older field note",
  type: "article",
  guideSection: undefined,
  createdAt: "2026-10-20T09:00:00.000Z",
});
const newNote = post({
  id: "n2",
  slug: "2026/11/25/new-note",
  title: "A newer field note",
  type: "article",
  guideSection: undefined,
  createdAt: "2026-11-25T09:00:00.000Z",
});

const VIETNAMESE_LABELS = /chương|sắp có|Chưa có/;
const INDEX_SUBTITLE = "Viết dài, nhiều chương, đọc theo thứ tự.";

beforeEach(() => {
  getPublishedSupabasePosts.mockReset();
});

describe("/series", () => {
  it("lists each series with its chapter count, and coming soon when it has none", async () => {
    getPublishedSupabasePosts.mockResolvedValue([caching, queues]);
    const { container } = render(await SeriesIndexPage());

    expect(screen.getByRole("heading", { level: 1, name: "Series" })).toBeInTheDocument();
    expect(screen.getByText("2 series")).toBeInTheDocument();

    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);

    const systemDesign = within(rows[0]);
    expect(systemDesign.getByText("2 chapters")).toBeInTheDocument();
    expect(systemDesign.getByText("System Design")).toBeInTheDocument();
    expect(systemDesign.getByRole("link")).toHaveAttribute("href", "/series/system-design");
    // The series description is the row's second line.
    expect(systemDesign.getByText(/^Notes and worked examples on designing systems/)).toBeInTheDocument();

    const javaCore = within(rows[1]);
    expect(javaCore.getByText("coming soon")).toBeInTheDocument();
    expect(javaCore.getByRole("link")).toHaveAttribute("href", "/series/java-core");
    expect(javaCore.getByText(/^Hiểu Java từ bản chất/)).toBeInTheDocument();

    // The subtitle is page copy and stays as written (it holds the word
    // "chương"); every other piece of text on the page is English.
    expect(screen.getByText(INDEX_SUBTITLE)).toBeInTheDocument();
    expect(container.textContent?.replace(INDEX_SUBTITLE, "")).not.toMatch(VIETNAMESE_LABELS);
  });

  it("says 1 chapter, not 1 chapters", async () => {
    getPublishedSupabasePosts.mockResolvedValue([caching]);
    render(await SeriesIndexPage());
    expect(screen.getByText("1 chapter")).toBeInTheDocument();
    expect(screen.queryByText("1 chapters")).toBeNull();
  });

  it("is a page frame with no reveal class", async () => {
    getPublishedSupabasePosts.mockResolvedValue([caching]);
    const { container } = render(await SeriesIndexPage());
    expect(container.firstElementChild).toHaveClass("page-frame");
    expect(container.querySelector(".reveal")).toBeNull();
  });
});

describe("a series hub", () => {
  const props = (topic: string) => ({ params: Promise.resolve({ topic }) });

  it("numbers chapters by section order and shows each description under its title", async () => {
    // Out of order on purpose: the numbers follow the section order, not the list.
    getPublishedSupabasePosts.mockResolvedValue([sharding, queues, caching]);
    const { container } = render(await GuideHubPage(props("system-design")));

    expect(screen.getByRole("heading", { level: 1, name: "System Design" })).toBeInTheDocument();
    expect(screen.getByText("3 chapters")).toBeInTheDocument();
    expect(screen.getByText(/^Notes and worked examples on designing systems/)).toBeInTheDocument();

    const concepts = screen.getByRole("heading", { level: 2, name: "Core Concepts" });
    expect(concepts).toHaveClass("font-serif", "text-lane", "font-light");
    expect(screen.getByRole("heading", { level: 2, name: "Key Technologies" })).toBeInTheDocument();

    const link = (title: string) => screen.getByRole("link", { name: new RegExp(title) });
    const row = (title: string) => link(title).closest("li") as HTMLElement;

    expect(within(row("caching")).getByText("1.1")).toBeInTheDocument();
    expect(within(row("queues")).getByText("1.2")).toBeInTheDocument();
    expect(within(row("sharding")).getByText("2.1")).toBeInTheDocument();

    // The chapter's description sits in the row under the title; a chapter with
    // none has no second line.
    expect(within(row("caching")).getByText("Why a cache helps and when it hurts.")).toBeInTheDocument();
    expect(link("caching")).toHaveAttribute("href", "/series/system-design/e2e-chapter-caching");
    expect(row("sharding").textContent).toBe("2.1E2E chapter: sharding");

    expect(container.firstElementChild).toHaveClass("page-frame");
    expect(container.querySelector(".reveal")).toBeNull();
    expect(screen.queryByText("No chapters yet.")).toBeNull();
    expect(screen.queryByText("Field notes")).toBeNull();
  });

  it("says No chapters yet. when the series has none", async () => {
    getPublishedSupabasePosts.mockResolvedValue([]);
    const { container } = render(await GuideHubPage(props("java-core")));

    expect(screen.getByRole("heading", { level: 1, name: "Java Core" })).toBeInTheDocument();
    expect(screen.getByText("0 chapters")).toBeInTheDocument();
    expect(screen.getByText("No chapters yet.")).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(container.textContent).not.toMatch(VIETNAMESE_LABELS);
  });

  it("lists the field notes newest first with home's date format", async () => {
    getPublishedSupabasePosts.mockResolvedValue([caching, oldNote, newNote]);
    const { container } = render(await GuideHubPage(props("system-design")));

    const heading = screen.getByRole("heading", { level: 2, name: "Field notes" });
    expect(heading).toHaveClass("font-serif", "text-lane", "font-light");
    expect(screen.getByText("Related posts from the blog.")).toBeInTheDocument();

    const section = heading.closest("section") as HTMLElement;
    const rows = within(section).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("A newer field note"),
      expect.stringContaining("An older field note"),
    ]);
    expect(within(rows[0]).getByText("25 Nov 2026")).toBeInTheDocument();
    expect(within(rows[1]).getByText("20 Oct 2026")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/blog/2026/11/25/new-note");

    expect(container.textContent).not.toMatch(VIETNAMESE_LABELS);
    expect(container.textContent).not.toMatch(/Bài viết kinh nghiệm/);
  });

  it("keeps the field notes block on a series with no chapters", async () => {
    getPublishedSupabasePosts.mockResolvedValue([{ ...newNote, tags: "java-core" }]);
    render(await GuideHubPage(props("java-core")));
    expect(screen.getByText("No chapters yet.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Field notes" })).toBeInTheDocument();
    expect(screen.getByText("25 Nov 2026")).toBeInTheDocument();
  });
});
