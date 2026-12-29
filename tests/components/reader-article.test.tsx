import { render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ReaderArticle } from "@/components/reader-article";

vi.mock("@/components/resume/reader-progress-tracker", () => ({
  ReaderProgressTracker: () => null,
}));
// Stands in for the counter of /admin/stats, to show which post it was given.
vi.mock("@/components/view-tracker", () => ({
  ViewTracker: ({ slug }: { slug: string }) => <i data-view-of={slug} />,
}));
vi.mock("@/components/resume/scroll-restorer", () => ({
  ScrollRestorer: () => null,
}));

beforeAll(() => {
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
});

beforeEach(() => {
  window.localStorage.clear();
});

const tocs = [
  { level: 2, text: "Baseline heading", href: "#baseline-heading" },
  { level: 3, text: "Deeper heading", href: "#deeper-heading" },
];

function renderArticle(extra: Partial<React.ComponentProps<typeof ReaderArticle>> = {}) {
  return render(
    <ReaderArticle
      slug="2026/12/01/e2e-baseline-post"
      title="E2E baseline post"
      backHref="/blog"
      backLabel="blog"
      description="A published post the fake holds from the build on."
      metaItems={["1 Dec 2026", "1 min read"]}
      tags={["e2e", "smoke"]}
      tocs={tocs}
      {...extra}
    >
      <h2 id="baseline-heading">Baseline heading</h2>
      <p>Baseline body text.</p>
    </ReaderArticle>,
  );
}

describe("ReaderArticle", () => {
  it("counts a view of the post", () => {
    const { container } = renderArticle();
    expect(container.querySelector('[data-view-of="2026/12/01/e2e-baseline-post"]')).not.toBeNull();
  });

  it("has the like button after the body and before the footer", () => {
    const { container } = renderArticle({ footer: <nav>the footer</nav> });
    const button = screen.getByRole("button", { name: "Like this post" });
    const order = [container.querySelector("[data-reader-content]")!, button, screen.getByText("the footer")];
    for (const [i, node] of order.slice(1).entries()) {
      expect(order[i].compareDocumentPosition(node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it("sits inside the page frame, in the order back link, title, description, meta row, body", () => {
    const { container } = renderArticle();

    expect(container.firstElementChild).toHaveClass("page-frame");

    const article = container.querySelector("article") as HTMLElement;
    const back = screen.getByRole("link", { name: "← blog" });
    expect(back).toHaveAttribute("href", "/blog");

    const title = screen.getByRole("heading", { level: 1, name: "E2E baseline post" });
    expect(title).toHaveClass("font-serif", "text-title", "font-light");

    const description = screen.getByText("A published post the fake holds from the build on.");
    expect(description).toHaveClass("font-serif", "text-ink-soft");

    const meta = screen.getByText("1 Dec 2026").parentElement as HTMLElement;
    expect(meta).toHaveClass("font-mono", "text-xs");

    const body = article.querySelector("[data-reader-content]") as HTMLElement;
    expect(body).not.toBeNull();

    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(back, title)).toBe(true);
    expect(follows(title, description)).toBe(true);
    expect(follows(description, meta)).toBe(true);
    expect(follows(meta, body)).toBe(true);
  });

  it("shows the meta items apart, with the tags as #tag links in the same row", () => {
    renderArticle();
    const row = screen.getByText("1 Dec 2026").parentElement as HTMLElement;
    expect(row).toContainElement(screen.getByText("1 min read"));
    const tag = screen.getByRole("link", { name: "#e2e" });
    expect(tag).toHaveAttribute("href", "/tags/e2e");
    expect(row).toContainElement(tag);
    expect(screen.getByRole("link", { name: "#smoke" })).toHaveAttribute("href", "/tags/smoke");
    // No separator characters between the items.
    expect(row.textContent).toBe("1 Dec 20261 min read#e2e#smoke");
  });

  it("has no author line, no avatar and no old Vietnamese label", () => {
    const { container } = renderArticle();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".rounded-full:not(button)")).toBeNull();
    expect(screen.queryByText(/Xuất bản|Cập nhật/)).toBeNull();
  });

  it("leaves out the description and the tags when there are none", () => {
    renderArticle({ description: null, tags: [] });
    // The meta row follows the title directly: no description line between.
    const next = screen.getByRole("heading", { level: 1 }).nextElementSibling as HTMLElement;
    expect(next.tagName).toBe("DIV");
    expect(next).toHaveTextContent("1 Dec 20261 min read");
    expect(screen.queryByRole("link", { name: /^#/ })).toBeNull();
  });

  it("sets serif, weight 400 on body headings h1 to h4 on the wrapper, not on the body", () => {
    const { container } = renderArticle();
    const wrapper = container.querySelector("[data-reader-content]")?.parentElement as HTMLElement;
    for (const h of ["h1", "h2", "h3", "h4"]) {
      expect(wrapper).toHaveClass(`prose-${h}:font-serif`, `prose-${h}:font-normal`);
    }
    expect(wrapper).toHaveClass("border-t", "border-border");
  });

  it("shows a mono contents label above mono links when there are headings", () => {
    const { container } = renderArticle();
    const label = screen.getByText("contents");
    expect(label).toHaveClass("font-mono", "text-xs");
    const rail = container.querySelector(".blog-sidebar") as HTMLElement;
    expect(rail).toContainElement(label);
    const link = screen.getByRole("link", { name: "Deeper heading" });
    expect(rail).toContainElement(link);
    expect(link).toHaveClass("text-muted-foreground");
    expect(link.parentElement).toHaveClass("font-mono", "text-xs");
  });

  it("has no contents label when the post has no headings", () => {
    renderArticle({ tocs: [] });
    expect(screen.queryByText("contents")).toBeNull();
  });

  it("offers reader settings as a mono Aa", async () => {
    renderArticle();
    const trigger = await screen.findByRole("button", { name: "Reader settings" });
    expect(trigger).toHaveTextContent("Aa");
    expect(trigger).toHaveClass("font-mono");
    expect(screen.getByRole("button", { name: "Toggle table of contents" })).toBeInTheDocument();
  });

  it("renders the footer and the header action it is given", () => {
    renderArticle({
      headerAction: <button type="button">Edit</button>,
      footer: <nav>the footer</nav>,
    });
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByText("the footer")).toBeInTheDocument();
  });
});
