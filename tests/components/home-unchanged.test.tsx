import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { version } from "@/package.json";
import { ContactScene } from "@/components/portfolio/scenes/ContactScene";
import { WrittenScene } from "@/components/portfolio/scenes/WrittenScene";
import { GUIDE_SERIES } from "@/lib/guides";

// The markup of home's Blog and Contact scenes. They share a row and data with
// other pages, so they are compared as exact strings, class order included: a
// change made for another page must not move home.

const ARROW =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-right hidden h-4 w-4 text-muted-foreground transition-colors group-hover:text-brand sm:block" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';

function writtenRow(href: string, date: string, title: string): string {
  return (
    `<li class="reveal border-t border-border">` +
    `<a class="group grid grid-cols-1 items-baseline gap-x-12 gap-y-1 py-5 sm:grid-cols-[180px_minmax(0,1fr)_24px]" href="${href}">` +
    `<span class="font-mono text-xs tabular-nums text-muted-foreground">${date}</span>` +
    `<span class="font-serif text-xl leading-snug transition-colors group-hover:text-brand sm:text-[1.75rem]">${title}</span>` +
    `${ARROW}</a></li>`
  );
}

function seriesLink(tag: string, title: string): string {
  return `<a class="inline-flex min-h-11 items-center transition-colors hover:text-brand" href="/series/${tag}">${title} →</a>`;
}

const BLOG_MARKUP =
  `<section id="blog" aria-labelledby="blog-title" class="border-t border-border px-5 sm:px-10 lg:px-14 scroll-mt-20 pb-6 pt-16 sm:pt-20 lg:pt-[6.5rem] ">` +
  `<div class="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 sm:mb-12">` +
  `<h2 id="blog-title" class="font-serif text-scene font-light">Blog</h2>` +
  `<a class="inline-flex min-h-11 items-end font-mono text-[13px] text-muted-foreground transition-colors hover:text-brand" href="/blog">see all 7 →</a>` +
  `</div><ul>` +
  writtenRow("/blog/2026/10/20/first", "20 Oct 2026", "First post") +
  writtenRow("/blog/2026/09/01/second", "1 Sep 2026", "Second post") +
  writtenRow("/blog/2025_05_31", "31 May 2025", "Third post") +
  `</ul>` +
  `<p class="reveal flex flex-wrap items-center gap-x-6 border-t border-border pt-3 font-mono text-xs text-muted-foreground"><span>series</span>` +
  seriesLink("system-design", "System Design") +
  seriesLink("java-core", "Java Core") +
  `</p></section>`;

const CONTACT_BEFORE =
  `<footer id="contact" aria-labelledby="contact-title" class="mt-14 scroll-mt-20 bg-inverse text-inverse-foreground px-5 sm:px-10 lg:px-14 pb-14 pt-20 sm:pt-24">` +
  `<h2 id="contact-title" class="reveal font-serif text-hail font-light">Say hello</h2>` +
  `<p class="reveal mt-6 max-w-[30ch] text-lg text-inverse-foreground/70">Open to backend and platform roles. Happy to send the CV on request.</p>` +
  `<a href="mailto:ttuquang282@gmail.com" class="reveal mt-8 inline-flex items-center gap-3 border-b border-inverse-foreground/40 pb-2 font-mono text-mailto transition-colors hover:border-inverse-foreground">ttuquang282@gmail.com` +
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-arrow-up-right h-5 w-5" aria-hidden="true"><path d="M7 7h10v10"></path><path d="M7 17 17 7"></path></svg></a>` +
  `<div class="mt-16 flex flex-wrap items-center justify-between gap-5 border-t border-inverse-foreground/15 pt-6">` +
  `<p class="font-mono text-xs text-inverse-foreground/60">ttqteo v${version} · make it work, then make it right.</p>` +
  `<div class="flex gap-6">` +
  `<a href="https://github.com/ttqteo" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center font-mono text-xs text-inverse-foreground/70 transition-colors hover:text-inverse-foreground">github/ttqteo</a>` +
  `<a href="https://www.linkedin.com/in/ttqteo" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center font-mono text-xs text-inverse-foreground/70 transition-colors hover:text-inverse-foreground">linkedin/ttqteo</a>` +
  `</div></div></footer>`;

describe("home pieces keep their markup", () => {
  it("WrittenScene renders three posts and the series", () => {
    const html = renderToStaticMarkup(
      <WrittenScene
        total={7}
        series={GUIDE_SERIES}
        entries={[
          { date: "20 Oct 2026", title: "First post", href: "/blog/2026/10/20/first" },
          { date: "1 Sep 2026", title: "Second post", href: "/blog/2026/09/01/second" },
          { date: "31 May 2025", title: "Third post", href: "/blog/2025_05_31" },
        ]}
      />,
    );
    expect(html).toBe(BLOG_MARKUP);
  });

  it("WrittenScene leaves the series line out while no series has a chapter", () => {
    const html = renderToStaticMarkup(<WrittenScene total={7} series={[]} entries={[]} />);
    expect(html).not.toContain("series");
  });

  it("ContactScene with no props renders the markup captured before the contact data moved", () => {
    expect(renderToStaticMarkup(<ContactScene />)).toBe(CONTACT_BEFORE);
  });

  it("ContactScene reveal={false} renders no reveal class and nothing else changes", () => {
    const html = renderToStaticMarkup(<ContactScene reveal={false} />);
    expect(html).not.toMatch(/\breveal\b/);
    expect(html).toBe(CONTACT_BEFORE.replaceAll("reveal ", ""));
  });
});
