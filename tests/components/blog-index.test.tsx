import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { BlogIndex } from "@/app/blog/components/blog-index";
import type { PostRow } from "@/lib/index-entries";

/** `day` 1 to 28 of January 2026, so a bigger day is a newer post. */
function row(title: string, tags: string[] = [], day = 4): PostRow {
  const dd = String(day).padStart(2, "0");
  return {
    date: `${day} Jan 2026`,
    year: 2026,
    createdAt: `2026-01-${dd}T09:00:00.000Z`,
    title,
    href: `/blog/${title}`,
    tags,
  };
}

const rows: PostRow[] = [
  row("aws lambda cold start", ["aws"], 3),
  row("jvm memory model", ["java"], 2),
  row("terraform state", ["aws", "devops"], 1),
];

beforeEach(() => {
  window.history.replaceState(null, "", "/blog");
});

describe("BlogIndex tag filter", () => {
  it("offers one button per distinct tag, with a count", () => {
    render(<BlogIndex rows={rows} />);
    expect(screen.getByRole("button", { name: "aws 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "java 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "devops 1" })).toBeInTheDocument();
  });

  it("narrows the list to posts carrying the clicked tag", () => {
    render(<BlogIndex rows={rows} />);

    fireEvent.click(screen.getByRole("button", { name: "aws 2" }));

    expect(screen.getByText("aws lambda cold start")).toBeInTheDocument();
    expect(screen.getByText("terraform state")).toBeInTheDocument();
    expect(screen.queryByText("jvm memory model")).not.toBeInTheDocument();
  });

  it("clears the filter when the active button is clicked again", () => {
    render(<BlogIndex rows={rows} />);

    const aws = screen.getByRole("button", { name: "aws 2" });
    fireEvent.click(aws);
    fireEvent.click(aws);

    expect(screen.getByText("jvm memory model")).toBeInTheDocument();
  });

  it("puts the active tag in the URL so the filtered view is linkable", () => {
    render(<BlogIndex rows={rows} />);

    fireEvent.click(screen.getByRole("button", { name: "java 1" }));
    expect(window.location.search).toBe("?tag=java");

    fireEvent.click(screen.getByRole("button", { name: "java 1" }));
    expect(window.location.search).toBe("");
  });

  it("applies a tag from the URL on first load", () => {
    window.history.replaceState(null, "", "/blog?tag=java");
    render(<BlogIndex rows={rows} />);

    expect(screen.getByText("jvm memory model")).toBeInTheDocument();
    expect(screen.queryByText("aws lambda cold start")).not.toBeInTheDocument();
  });

  it("marks the active button with aria-pressed", () => {
    render(<BlogIndex rows={rows} />);

    const aws = screen.getByRole("button", { name: "aws 2" });
    expect(aws).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(aws);
    expect(aws).toHaveAttribute("aria-pressed", "true");
  });

  it("renders no filter group when nothing is tagged", () => {
    render(<BlogIndex rows={[row("untagged post")]} />);
    expect(screen.queryByRole("group", { name: "Filter by tag" })).not.toBeInTheDocument();
  });

  it("labels the filter group `Filter by tag` and ends it with a link to every tag", () => {
    render(<BlogIndex rows={rows} />);
    const group = screen.getByRole("group", { name: "Filter by tag" });
    expect(within(group).getByRole("link", { name: "all tags →" })).toHaveAttribute("href", "/tags");
  });

  it("starts with `all <n>` pressed, and pressing it clears the filter", () => {
    render(<BlogIndex rows={rows} />);

    const all = screen.getByRole("button", { name: "all 3" });
    expect(all).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "java 1" }));
    expect(all).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("aws lambda cold start")).not.toBeInTheDocument();

    fireEvent.click(all);
    expect(all).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("");
    expect(screen.getByText("aws lambda cold start")).toBeInTheDocument();
    expect(screen.getByText("jvm memory model")).toBeInTheDocument();
  });

  it("says so when no post carries the tag from the URL", () => {
    window.history.replaceState(null, "", "/blog?tag=nope");
    render(<BlogIndex rows={rows} />);

    expect(screen.getByText("No posts tagged nope.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Latest post:/ })).not.toBeInTheDocument();
  });
});

describe("BlogIndex featured post", () => {
  it("opens the list with the newest post, with its label, date and read time", () => {
    const withTime = rows.map((r) =>
      r.title === "aws lambda cold start" ? { ...r, readMinutes: 4, description: "Why a first call is slow." } : r,
    );
    render(<BlogIndex rows={withTime} />);

    const featured = screen.getByRole("link", { name: "Latest post: aws lambda cold start" });
    expect(featured).toHaveAttribute("href", "/blog/aws lambda cold start");
    expect(within(featured).getByText("latest")).toBeInTheDocument();
    expect(within(featured).getByText("3 Jan 2026")).toBeInTheDocument();
    expect(within(featured).getByText("4 min read")).toBeInTheDocument();
    expect(within(featured).getByText("Why a first call is slow.")).toBeInTheDocument();
    expect(within(featured).getByText("read →")).toBeInTheDocument();
  });

  it("features the newest post even when it is not first in the list", () => {
    render(<BlogIndex rows={[row("old", [], 1), row("new", [], 9), row("mid", [], 5)]} />);
    expect(screen.getByRole("link", { name: "Latest post: new" })).toBeInTheDocument();
  });

  it("does not repeat the featured post in the rows below", () => {
    render(<BlogIndex rows={rows} />);

    expect(screen.getAllByText("aws lambda cold start")).toHaveLength(1);
    // The other two are rows, grouped under their year.
    expect(screen.getByRole("heading", { level: 2, name: "2026" })).toBeInTheDocument();
    expect(screen.getByText("jvm memory model")).toBeInTheDocument();
    expect(screen.getByText("terraform state")).toBeInTheDocument();
  });

  it("is gone while a tag is active, and the post is a row again", () => {
    render(<BlogIndex rows={rows} />);

    fireEvent.click(screen.getByRole("button", { name: "aws 2" }));

    expect(screen.queryByRole("link", { name: /^Latest post:/ })).not.toBeInTheDocument();
    expect(screen.queryByText("latest")).not.toBeInTheDocument();
    expect(screen.getAllByText("aws lambda cold start")).toHaveLength(1);
  });

  it("comes back when the filter is cleared", () => {
    render(<BlogIndex rows={rows} />);

    fireEvent.click(screen.getByRole("button", { name: "aws 2" }));
    fireEvent.click(screen.getByRole("button", { name: "all 3" }));

    expect(screen.getByRole("link", { name: "Latest post: aws lambda cold start" })).toBeInTheDocument();
  });
});

describe("BlogIndex paging", () => {
  // 25 posts, newest first as the page sends them: the newest is featured and
  // the other 24 take two pages (20 and 4).
  const many = Array.from({ length: 25 }, (_, i) =>
    row(`post ${String(i + 1).padStart(2, "0")}`, [], i + 1),
  ).reverse();

  it("makes two pages of 25 posts, the first holding the featured post and 20 rows", () => {
    render(<BlogIndex rows={many} />);

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Latest post: post 25" })).toBeInTheDocument();
    // 20 rows, each a link with a date: the featured link is not one of them.
    const rowLinks = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/blog/post "));
    expect(rowLinks).toHaveLength(21); // 20 rows and the featured post
    expect(screen.getByText("post 05")).toBeInTheDocument();
    expect(screen.queryByText("post 04")).not.toBeInTheDocument();
  });

  it("shows the rest on page 2, with no featured post, and prev brings page 1 back", () => {
    render(<BlogIndex rows={many} />);

    fireEvent.click(screen.getByRole("link", { name: "next →" }));

    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(window.location.search).toBe("?page=2");
    expect(screen.queryByRole("link", { name: /^Latest post:/ })).not.toBeInTheDocument();
    expect(screen.getByText("post 04")).toBeInTheDocument();
    expect(screen.getByText("post 01")).toBeInTheDocument();
    expect(screen.queryByText("post 05")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "← prev" }));

    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Latest post: post 25" })).toBeInTheDocument();
  });

  it("applies a page from the URL on first load", () => {
    window.history.replaceState(null, "", "/blog?page=2");
    render(<BlogIndex rows={many} />);

    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByText("post 01")).toBeInTheDocument();
  });

  it("holds one page when the featured post and 20 rows are all there is", () => {
    render(<BlogIndex rows={many.slice(0, 21)} />);
    expect(screen.queryByText(/^\d+ \/ \d+$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "next →" })).not.toBeInTheDocument();
  });
});
