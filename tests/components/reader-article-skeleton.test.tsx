import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReaderArticleSkeleton } from "@/components/reader-article-skeleton";

// A post's loading state cannot be reached in a browser: both post routes have
// generateStaticParams and revalidate = 300, so Next waits for the whole page
// before it answers a first visit. A unit render covers it instead.
describe("ReaderArticleSkeleton", () => {
  it("renders inside the page frame, and carries the hook a step finds it by", () => {
    const { container } = render(<ReaderArticleSkeleton />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).toHaveClass("page-frame");
    expect(container.querySelectorAll("[data-reader-skeleton]")).toHaveLength(1);
    expect(frame.querySelector("[data-reader-skeleton]")).not.toBeNull();
  });

  it("has no avatar circle", () => {
    const { container } = render(<ReaderArticleSkeleton />);
    expect(container.querySelector(".rounded-full")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("does not fade in: home is the only page with .reveal", () => {
    const { container } = render(<ReaderArticleSkeleton />);
    expect(container.querySelector(".reveal")).toBeNull();
  });

  it("holds the article column and the contents rail", () => {
    const { container } = render(<ReaderArticleSkeleton />);
    expect(container.querySelector("article")).not.toBeNull();
    expect(container.querySelector("aside")).not.toBeNull();
    // Back link, title, description, three meta pieces, body lines and the
    // contents lines: the bars of the shape that arrives.
    expect(container.querySelectorAll(".bg-muted").length).toBeGreaterThanOrEqual(20);
  });
});
