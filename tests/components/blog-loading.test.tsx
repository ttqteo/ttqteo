import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Loading from "@/app/blog/loading";

// /blog is static and every link prefetches it whole, so no browser step can
// show this state. This render is its check.
describe("/blog loading state", () => {
  it("renders inside the page frame, so the shell's 720px column is dropped", () => {
    const { container } = render(<Loading />);
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).toHaveClass("page-frame");
    expect(container.querySelectorAll(".page-frame")).toHaveLength(1);
  });

  it("holds a title bar and the bars of the rows", () => {
    const { container } = render(<Loading />);
    const frame = container.querySelector(".page-frame") as HTMLElement;
    expect(frame.querySelectorAll('[data-skeleton="title"]')).toHaveLength(1);
    expect(frame.querySelectorAll('[data-skeleton="row"]').length).toBeGreaterThanOrEqual(3);
    // Every bar pulses; nothing in the skeleton is real text.
    expect(frame.querySelectorAll(".animate-pulse").length).toBeGreaterThan(4);
    expect(frame.textContent).toBe("");
  });

  it("has no reveal animation and no round avatar", () => {
    const { container } = render(<Loading />);
    expect(container.querySelector(".reveal")).toBeNull();
    expect(container.querySelector(".rounded-full")).toBeNull();
  });
});
