import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BackLink, PageFrame, PageTitle } from "@/components/page-frame";
import { WrittenRow } from "@/components/portfolio/WrittenRow";

describe("PageFrame", () => {
  it("carries the page-frame class that widens the shell, and the frame sizes", () => {
    const { container } = render(
      <PageFrame>
        <p>inside</p>
      </PageFrame>,
    );
    const frame = container.firstElementChild as HTMLElement;
    expect(frame).toHaveClass("page-frame", "mx-auto", "w-full", "max-w-[1280px]");
    expect(frame).toHaveClass("px-5", "sm:px-10", "lg:px-14", "lg:pt-[72px]", "pb-24");
    expect(frame).toHaveTextContent("inside");
  });

  it("merges className", () => {
    const { container } = render(<PageFrame className="extra-class">x</PageFrame>);
    expect(container.firstElementChild).toHaveClass("page-frame", "extra-class");
  });
});

describe("PageTitle", () => {
  it("renders an h1 with the title and nothing else by default", () => {
    const { container } = render(<PageTitle title="Blog" />);
    expect(screen.getByRole("heading", { level: 1, name: "Blog" })).toHaveClass(
      "font-serif",
      "text-scene",
      "font-light",
    );
    expect(container.querySelector("header")).not.toBeNull();
    expect(container.querySelector("p")).toBeNull();
    expect(screen.queryByText("5 posts")).toBeNull();
  });

  it("shows the count and the subtitle when given", () => {
    render(<PageTitle title="Blog" count="5 posts" subtitle="Notes on building things." />);
    expect(screen.getByText("5 posts")).toHaveClass("font-mono", "text-[13px]", "text-muted-foreground");
    expect(screen.getByText("Notes on building things.")).toHaveClass("font-serif", "text-ink-soft");
  });

  it("keeps a count of zero", () => {
    render(<PageTitle title="Tags" count={0} />);
    expect(screen.getByText("0")).toBeInTheDocument();
  });
});

describe("BackLink", () => {
  it("reads an arrow and its label and links to its href", () => {
    render(<BackLink href="/blog">blog</BackLink>);
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("← blog");
    expect(link).toHaveAttribute("href", "/blog");
    expect(link).toHaveClass("font-mono", "text-[13px]", "min-h-11", "hover:text-brand");
  });
});

describe("WrittenRow", () => {
  it("renders the meta, the title and the link", () => {
    render(
      <ul>
        <WrittenRow href="/blog/a" meta="20 Oct 2026" title="A post" />
      </ul>,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/blog/a");
    expect(link).toHaveTextContent("20 Oct 2026");
    expect(link).toHaveTextContent("A post");
  });

  it("adds the description line only when given, and it does not turn orange on hover", () => {
    const { rerender } = render(
      <ul>
        <WrittenRow href="/s/a" meta="3 chapters" title="Series" />
      </ul>,
    );
    expect(screen.queryByText("About the series")).toBeNull();

    rerender(
      <ul>
        <WrittenRow href="/s/a" meta="3 chapters" title="Series" description="About the series" />
      </ul>,
    );
    const description = screen.getByText("About the series");
    expect(description).toHaveClass("font-serif", "text-ink-soft");
    expect(description.className).not.toContain("hover:text-brand");
    expect(screen.getByText("Series")).toHaveClass("group-hover:text-brand");
  });

  it("puts className on the li", () => {
    const { container } = render(
      <ul>
        <WrittenRow href="/x" meta="m" title="t" className="reveal" />
      </ul>,
    );
    const li = container.querySelector("li") as HTMLElement;
    expect(li).toHaveClass("reveal", "border-t", "border-border");
    expect(li.querySelector("a")?.className).not.toContain("reveal");
  });
});
