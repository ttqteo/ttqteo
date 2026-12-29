import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PostsBrowser } from "@/app/admin/posts-browser";
import { DEFAULT_QUERY } from "@/lib/admin-posts";
import type { UnifiedPost } from "@/lib/posts";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

afterEach(cleanup);

const row = (id: string, title: string, extra: Partial<UnifiedPost> = {}): UnifiedPost => ({
  id,
  slug: id,
  title,
  isPublished: false,
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-01T00:00:00Z",
  source: "supabase",
  type: "article",
  ...extra,
});

const show = (view: "all" | "trash", posts: UnifiedPost[]) =>
  render(
    <PostsBrowser
      active={view === "trash" ? [] : posts}
      trash={view === "trash" ? posts : []}
      views={{}}
      initialQuery={{ ...DEFAULT_QUERY, view }}
    />,
  );

/** The mark beside a title, or null. */
const markOf = (title: string) =>
  screen.getByRole("link", { name: title }).parentElement!.querySelector("[data-html-mark]");

describe("the post list marks HTML posts", () => {
  it("marks only the HTML one", () => {
    show("all", [row("a", "Page", { format: "html" }), row("b", "Plain", { format: "normal" }), row("c", "Old")]);

    expect(markOf("Page")).toHaveTextContent("HTML");
    expect(markOf("Plain")).toBeNull();
    expect(markOf("Old")).toBeNull();
    // Shown on a phone too: nothing hides it below a breakpoint.
    expect(markOf("Page")!.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  it("marks it in the trash too", () => {
    const deletedAt = "2026-12-02T00:00:00Z";
    show("trash", [
      row("a", "Page", { format: "html", deletedAt }),
      row("b", "Plain", { deletedAt }),
    ]);

    // A trashed row has no link: its title is a span.
    const beside = (title: string) =>
      screen.getByText(title).parentElement!.querySelector("[data-html-mark]");
    expect(beside("Page")).toHaveTextContent("HTML");
    expect(beside("Plain")).toBeNull();
  });
});

describe("the New button", () => {
  it("opens a menu with both kinds and their addresses", async () => {
    show("all", []);
    const trigger = screen.getByRole("button", { name: "New" });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });

    expect(await screen.findByRole("menuitem", { name: "Bài thường" })).toHaveAttribute(
      "href",
      "/admin/edit/new",
    );
    expect(screen.getByRole("menuitem", { name: "Bài HTML" })).toHaveAttribute(
      "href",
      "/admin/edit/new?format=html",
    );
  });
});
