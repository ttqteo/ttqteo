import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UnifiedPost } from "@/lib/posts";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  getUser: async () => ({ id: "u1" }),
  createSupabaseServerClient: async () => ({ rpc }),
}));
// The real one makes a Supabase client as soon as it is imported.
vi.mock("@/lib/posts", () => ({ getAllPosts: vi.fn(), getSupabasePosts: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { PostsBrowser } from "@/app/admin/posts-browser";
import { loadPostViews } from "@/app/admin/posts-data";
import { DEFAULT_QUERY } from "@/lib/admin-posts";

const row = (slug: string, updatedAt: string): UnifiedPost => ({
  id: slug,
  slug,
  title: `Title ${slug}`,
  isPublished: true,
  createdAt: updatedAt,
  updatedAt,
  source: "supabase",
  type: "article",
});

const posts = [
  row("new", "2026-12-03T00:00:00Z"),
  row("middle", "2026-12-02T00:00:00Z"),
  row("old", "2026-12-01T00:00:00Z"),
];

const show = (views: Record<string, number> | null) =>
  render(<PostsBrowser active={posts} trash={[]} views={views} initialQuery={DEFAULT_QUERY} />);

/** The views column from top to bottom. */
const column = () => screen.getAllByTestId("post-views").map((cell) => cell.textContent);

afterEach(cleanup);

describe("the views in the post list", () => {
  it("shows the views of each post, and 0 for a post nobody opened", () => {
    show({ old: 1218, middle: 4 });
    expect(column()).toEqual(["0", "4", "1,218"]);
  });

  it("sorts by views from the column's header", () => {
    show({ old: 1218, middle: 4 });
    fireEvent.click(screen.getByRole("link", { name: "views" }));
    expect(column()).toEqual(["1,218", "4", "0"]);
    fireEvent.click(screen.getByRole("link", { name: "views" }));
    expect(column()).toEqual(["0", "4", "1,218"]);
  });

  it("does not claim 0 when the numbers did not load", () => {
    show(null);
    expect(column()).toEqual(["–", "–", "–"]);
  });
});

describe("loadPostViews", () => {
  beforeEach(() => rpc.mockReset());

  it("gives the lifetime views by slug", async () => {
    rpc.mockResolvedValue({
      data: { days: [], hours: [], totals: [{ slug: "old", views: 1218 }, { slug: "middle", views: 4 }] },
      error: null,
    });
    expect(await loadPostViews()).toEqual({ old: 1218, middle: 4 });
    expect(rpc).toHaveBeenCalledWith("post_view_report");
  });

  it("gives null when the database does not count views yet", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "no function" } });
    expect(await loadPostViews()).toBeNull();
  });

  it("gives null on an error, so the list of posts still opens", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "500", message: "database is down" } });
    expect(await loadPostViews()).toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("[admin]"), expect.stringContaining("database is down"));
    log.mockRestore();
  });
});
