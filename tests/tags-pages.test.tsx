import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TagPage from "@/app/tags/[tag]/page";
import TagsIndexPage from "@/app/tags/page";
import { GUIDE_SERIES } from "@/lib/guides";
import type { UnifiedPost } from "@/lib/posts";

vi.mock("@/lib/posts", () => ({ getPublishedPosts: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { getPublishedPosts } from "@/lib/posts";

const published = vi.mocked(getPublishedPosts);

function post(id: string, overrides: Partial<UnifiedPost> = {}): UnifiedPost {
  return {
    id,
    slug: `slug-${id}`,
    title: `Post ${id}`,
    type: "article",
    isPublished: true,
    source: "supabase",
    createdAt: "2026-03-10T09:00:00.000Z",
    updatedAt: "2026-03-10T09:00:00.000Z",
    tags: "",
    ...overrides,
  };
}

const series = GUIDE_SERIES[0];

const tagged: UnifiedPost[] = [
  post("1", { tags: "ai", createdAt: "2026-03-10T09:00:00.000Z" }),
  post("2", { tags: `${series.tag}, ai`, createdAt: "2025-08-02T09:00:00.000Z" }),
  post("3", {
    type: "guide",
    slug: "chapter-one",
    tags: series.tag,
    createdAt: "2025-06-01T09:00:00.000Z",
  }),
  post("4", { tags: "" }),
];

beforeEach(() => {
  published.mockReset();
});

describe("/tags", () => {
  it("says there is nothing yet, in English, when no post is tagged", async () => {
    published.mockResolvedValue([]);
    render(await TagsIndexPage());

    expect(screen.getByRole("heading", { level: 1, name: "Tags" })).toBeInTheDocument();
    expect(screen.getByText("No tagged posts yet.")).toBeInTheDocument();
    expect(screen.queryByText(/Chưa có/)).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it("says the same when posts exist but none carries a tag", async () => {
    published.mockResolvedValue([post("1"), post("2")]);
    render(await TagsIndexPage());

    expect(screen.getByText("No tagged posts yet.")).toBeInTheDocument();
  });

  it("lists one row per tag, with its post count in the left column", async () => {
    published.mockResolvedValue(tagged);
    render(await TagsIndexPage());

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);

    // Busiest first: `ai` has two posts, the series tag has two as well, and
    // ties go alphabetically.
    const ai = screen.getByRole("link", { name: /^2 posts\s*ai/ });
    expect(ai).toHaveAttribute("href", "/tags/ai");
    expect(within(ai).getByText("2 posts")).toHaveClass("font-mono");

    const seriesRow = screen.getByRole("link", { name: new RegExp(series.tag) });
    expect(seriesRow).toHaveAttribute("href", `/tags/${series.tag}`);
    expect(within(seriesRow).getByText("2 posts")).toHaveClass("font-mono");
  });

  it("says `1 post` for a tag with one post", async () => {
    published.mockResolvedValue([post("1", { tags: "solo" })]);
    render(await TagsIndexPage());

    expect(screen.getByText("1 post")).toBeInTheDocument();
    expect(screen.queryByText("1 posts")).not.toBeInTheDocument();
  });

  it("gives a tag that is also a series the line `series`, and no other tag", async () => {
    published.mockResolvedValue(tagged);
    render(await TagsIndexPage());

    const seriesRow = screen.getByRole("link", { name: new RegExp(series.tag) });
    expect(within(seriesRow).getByText("series")).toBeInTheDocument();

    const ai = screen.getByRole("link", { name: /^2 posts\s*ai/ });
    expect(within(ai).queryByText("series")).not.toBeInTheDocument();
    expect(screen.getAllByText("series")).toHaveLength(1);
  });
});

describe("/tags/<tag>", () => {
  it("opens with the way back, the tag and its count, then the posts under their years", async () => {
    published.mockResolvedValue(tagged);
    render(await TagPage({ params: Promise.resolve({ tag: "ai" }) }));

    expect(screen.getByRole("link", { name: "← all tags" })).toHaveAttribute("href", "/tags");
    expect(screen.getByRole("heading", { level: 1, name: "#ai" })).toBeInTheDocument();
    expect(screen.getByText("2 posts")).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 2, name: "2026" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "2025" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Post 1/ })).toHaveAttribute("href", "/blog/slug-1");
    // A tag that is not a series has no series row.
    expect(screen.queryByText("series")).not.toBeInTheDocument();
  });

  it("puts a series row with its description above the posts", async () => {
    published.mockResolvedValue(tagged);
    render(await TagPage({ params: Promise.resolve({ tag: series.tag }) }));

    const row = screen.getByRole("link", { name: new RegExp(`^series\\s*${series.title}`) });
    expect(row).toHaveAttribute("href", `/series/${series.tag}`);
    expect(within(row).getByText(series.description)).toBeInTheDocument();

    // The chapter links to its series URL, not to /blog.
    expect(screen.getByRole("link", { name: /Post 3/ })).toHaveAttribute(
      "href",
      `/series/${series.tag}/chapter-one`,
    );
  });

  it("is a 404 for a tag no post carries", async () => {
    published.mockResolvedValue(tagged);
    await expect(TagPage({ params: Promise.resolve({ tag: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
