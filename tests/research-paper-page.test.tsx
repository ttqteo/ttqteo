import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ResearchPaperPage, { generateMetadata, generateStaticParams } from "@/app/research/[slug]/page";
import { PaperPage } from "@/components/paper/paper-page";
import { PublicationList } from "@/components/portfolio/PublicationList";
import { ResearchScene } from "@/components/portfolio/scenes/ResearchScene";
import { getPaperDetail, paperSlugs } from "@/data/papers";
import type { Text } from "@/data/papers/types";
import { publications } from "@/data/research";

vi.mock("@/components/view-tracker", () => ({
  ViewTracker: ({ slug }: { slug: string }) => <i data-view-of={slug} />,
}));

const ID = "aamas2027-findings";
const publication = publications.find((p) => p.id === ID)!;
const detail = getPaperDetail(ID)!;
const page = () => <PaperPage publication={publication} detail={detail} />;
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

/** Every { en, vi } pair in the page's data, however deep. */
function texts(value: unknown): Text[] {
  if (typeof value !== "object" || value === null) return [];
  if ("en" in value && "vi" in value) return [value as Text];
  return Object.values(value).flatMap(texts);
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the paper data", () => {
  it("has a publication entry for every detail page", () => {
    for (const slug of paperSlugs) {
      expect(publications.find((p) => p.id === slug)).toBeDefined();
    }
  });

  it("has no em dash and no empty text in either language", () => {
    const all = texts(detail);
    expect(all.length).toBeGreaterThan(40);
    for (const { en, vi } of all) {
      expect(en.trim() && vi.trim()).toBeTruthy();
      expect(en + vi).not.toContain("—");
    }
  });

  it("names the venue in full and cites the same title, with no DOI or pages", () => {
    const json = JSON.stringify(detail);
    expect(json.replaceAll("Findings of AAMAS 2027", "")).not.toMatch(/\bAAMAS|Proceedings/);
    const citation = detail.chapters.flatMap((c) => c.blocks).find((b) => b.kind === "citation")!;
    expect(citation.bibtex.replace(/[{}]/g, "")).toContain(publication.title);
    expect(citation.bibtex).not.toMatch(/doi|pages|url/i);
  });
});

describe("/research/[slug]", () => {
  it("prerenders the paper and gives it a title and a description", async () => {
    expect(generateStaticParams()).toContainEqual({ slug: ID });
    const metadata = await generateMetadata(params(ID));
    expect(metadata.title).toBe(publication.title);
    expect(metadata.description).toBeTruthy();
  });

  it("counts its views under its own address, apart from the posts", async () => {
    const { container } = render(await ResearchPaperPage(params(ID)));
    expect(container.querySelector("[data-view-of]")).toHaveAttribute("data-view-of", `research/${ID}`);
  });

  it("has a line for every paper in the SQL file, or the database refuses its views", () => {
    const sql = readFileSync("supabase/add_post_views.sql", "utf8");
    for (const slug of paperSlugs) expect(sql).toContain(`('research/${slug}', 'epoch', 'other', 0)`);
  });

  it("answers an unknown slug with not found", async () => {
    await expect(ResearchPaperPage(params("nope"))).rejects.toThrow(/404|NOT_FOUND/);
  });
});

describe("links to the page", () => {
  it("links the title on /research, and keeps a plain title without a detail page", () => {
    render(
      <PublicationList self="" entries={[publication, { ...publication, id: "other", title: "Other paper" }]} />,
    );
    expect(screen.getByRole("link", { name: publication.title })).toHaveAttribute("href", `/research/${ID}`);
    expect(screen.getByText("Other paper").closest("a")).toBeNull();
  });

  it("links the title on home, and keeps a plain title without a detail page", () => {
    render(<ResearchScene entries={[publication, { ...publication, id: "other", title: "Other paper" }]} />);
    expect(screen.getByRole("link", { name: publication.title })).toHaveAttribute("href", `/research/${ID}`);
    expect(screen.getByText("Other paper").closest("a")).toBeNull();
  });
});

describe("the paper on home", () => {
  it("is described in plain words, and by its note without a detail page", () => {
    const { container } = render(
      <ResearchScene entries={[publication, { ...publication, id: "other", note: "A note." }]} />,
    );
    expect(screen.getByText(detail.intro.en)).toBeInTheDocument();
    expect(screen.getByText("A note.")).toBeInTheDocument();
    expect(container).not.toHaveTextContent(publication.note!);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
  });
});

describe("the link to the code", () => {
  const REPO = "https://github.com/ttqteo/deltapov";

  it("is on the paper page and in the list on /research", () => {
    const { unmount } = render(page());
    expect(screen.getByRole("link", { name: /Code and data/ })).toHaveAttribute("href", REPO);
    unmount();
    render(<PublicationList self="" entries={[publication]} />);
    expect(screen.getByRole("link", { name: "[code]" })).toHaveAttribute("href", REPO);
  });

  it("is left out for a paper with no repo", () => {
    render(<PaperPage publication={{ ...publication, links: undefined }} detail={detail} />);
    expect(screen.queryByRole("link", { name: /Code and data/ })).toBeNull();
  });
});

describe("the language switch", () => {
  it("changes every text block, sets lang and keeps the paper title in English", () => {
    const { container } = render(page());
    const root = container.querySelector(".page-frame > [lang]")!;
    expect(root).toHaveAttribute("lang", "en");
    expect(root).toHaveTextContent(detail.summary.en);

    fireEvent.click(button(/^VI/));
    expect(root).toHaveAttribute("lang", "vi");
    // Step texts show one at a time; the diagram test covers them.
    const { chapters, ...header } = detail;
    const shown = texts([header, chapters.map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.kind !== "pipeline") }))]);
    // The citation stays in English and has its own "To appear".
    root.querySelector("pre")!.textContent = "";
    for (const { en, vi } of shown) {
      expect(root).toHaveTextContent(vi);
      // One word such as "Pipeline" can also be part of other Vietnamese text.
      if (en !== vi && en.includes(" ")) expect(root).not.toHaveTextContent(en);
    }
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveTextContent(publication.title!);
    expect(title).toHaveAttribute("lang", "en");
  });

  it("remembers the choice", () => {
    const first = render(page());
    fireEvent.click(button(/^VI/));
    first.unmount();
    render(page());
    expect(button(/^VI/)).toHaveAttribute("aria-pressed", "true");
  });

  it("still switches when the browser blocks storage", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    render(page());
    fireEvent.click(button(/^VI/));
    expect(button(/^VI/)).toHaveAttribute("aria-pressed", "true");
    // Storage works again, so this choice is saved and the one held in memory goes.
    vi.unstubAllGlobals();
    fireEvent.click(button(/^EN/));
  });

  it("hydrates the English markup without an error when Vietnamese is saved", async () => {
    localStorage.setItem(`paper-lang:${ID}`, "vi");
    const container = document.createElement("div");
    container.innerHTML = renderToString(page());
    expect(container).toHaveTextContent(detail.summary.en);
    document.body.append(container);

    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(container, page(), { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container).toHaveTextContent(detail.summary.vi);
    act(() => root.unmount());
    container.remove();
  });
});

describe("the data charts", () => {
  it("has parts that add up to the number in each title", () => {
    const shares = detail.chapters.flatMap((c) => c.blocks).find((b) => b.kind === "shares")!;
    for (const { title, parts } of shares.bars) {
      const total = parts.reduce((sum, part) => sum + part.value, 0);
      expect(parseInt(title.en, 10)).toBe(total);
      expect(parseInt(title.vi, 10)).toBe(total);
    }
  });
});

describe("the pipeline diagram", () => {
  it("shows the text of the step that is pressed", () => {
    render(page());
    const pipeline = detail.chapters.flatMap((c) => c.blocks).find((b) => b.kind === "pipeline")!;
    const diagram = within(screen.getByRole("group", { name: "Pipeline steps" }));
    for (const { label, text } of Object.values(pipeline.steps)) {
      const step = diagram.getByRole("button", { name: label.en });
      fireEvent.click(step);
      expect(step).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByText(text.en)).toBeInTheDocument();
    }
    expect(diagram.getAllByRole("button", { pressed: true })).toHaveLength(1);
  });
});

describe("the outline", () => {
  it("links every chapter and marks the one that was clicked", () => {
    const { container } = render(page());
    const nav = within(screen.getByRole("navigation", { name: "On this page" }));
    for (const chapter of detail.chapters) {
      const link = nav.getByRole("link", { name: new RegExp(`${chapter.title.en}$`) });
      expect(container.querySelector(link.getAttribute("href")!)).not.toBeNull();
      fireEvent.click(link);
      expect(link).toHaveAttribute("aria-current", "location");
    }
  });

  it("names the paper on the phone button once the title has scrolled away", () => {
    let report: (entries: unknown[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: typeof report) {}
        // next/link watches its links too; only the title's observer matters here.
        observe(target: Element) {
          if (target.tagName === "H1") report = this.callback;
        }
        unobserve() {}
        disconnect() {}
      },
    );
    render(page());
    const toggle = button(/On this page/);
    expect(toggle).not.toHaveTextContent(publication.title!);
    act(() => report([{ isIntersecting: false, boundingClientRect: { top: -300 } }]));
    expect(toggle).toHaveTextContent(publication.title!);
    act(() => report([{ isIntersecting: true, boundingClientRect: { top: 80 } }]));
    expect(toggle).not.toHaveTextContent(publication.title!);
  });

  it("opens from its button and closes on Escape, back on the button", () => {
    render(page());
    const toggle = button(/On this page/);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const link = screen.getByRole("link", { name: /How to cite$/ });
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });
});

describe("the citation", () => {
  it("copies the BibTeX entry and says so", async () => {
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    render(page());
    fireEvent.click(button("Copy BibTeX"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Copied"));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("@inproceedings{"));
  });

  it("says when the browser refuses to copy", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(page());
    fireEvent.click(button("Copy BibTeX"));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/Could not copy/));
  });
});
