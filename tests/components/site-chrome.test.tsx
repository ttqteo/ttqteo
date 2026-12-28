import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Footer } from "@/components/footer";
import { NAVLINKS, Navbar } from "@/components/navbar";
import { AvatarDisc } from "@/components/portfolio/AvatarDisc";
import { SceneBar } from "@/components/portfolio/scenes/SceneBar";
import { EMAIL, GITHUB_URL, SIGNATURE } from "@/data/contact";

vi.mock("next/navigation", () => ({ usePathname: () => "/blog/x" }));

const TITLES = ["projects", "blog", "research", "about"];

// The markup below was captured from SceneBar before its round logo moved into
// AvatarDisc. Home must not change, class order included, so it is compared as
// one exact string.

const AVATAR_PRELOAD =
  '<link rel="preload" as="image" imageSrcSet="/_next/image?url=%2Fimages%2Favatar.png&amp;w=48&amp;q=75 1x, /_next/image?url=%2Fimages%2Favatar.png&amp;w=96&amp;q=75 2x"/>';

const AVATAR_LINK =
  '<a aria-label="ttqteo, back to top" class="block size-9 shrink-0 overflow-hidden rounded-full bg-white ring-1 ring-border transition-shadow hover:ring-brand" href="#top">' +
  '<img alt="" width="36" height="36" decoding="async" data-nimg="1" class="size-full scale-[1.3]" style="color:transparent" srcSet="/_next/image?url=%2Fimages%2Favatar.png&amp;w=48&amp;q=75 1x, /_next/image?url=%2Fimages%2Favatar.png&amp;w=96&amp;q=75 2x" src="/_next/image?url=%2Fimages%2Favatar.png&amp;w=96&amp;q=75"/></a>';

const SUN =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-sun h-[1.1rem] w-[1.1rem] rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></svg>';
const MOON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-moon absolute h-[1.1rem] w-[1.1rem] rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>';

const sectionLink = (id: string) =>
  `<li><a class="font-mono text-xs text-muted-foreground transition-colors hover:text-brand" href="#${id}">${id}</a></li>`;

const SCENEBAR_BEFORE =
  AVATAR_PRELOAD +
  '<div class="sticky top-0 z-20 flex items-center justify-between gap-4 bg-background/95 px-5 py-3 backdrop-blur-sm sm:px-10 lg:px-14">' +
  AVATAR_LINK +
  '<nav aria-label="Sections" class="flex items-center gap-1 sm:gap-5"><ul class="hidden items-center gap-5 sm:flex">' +
  ["research", "experience", "built", "blog", "contact"].map(sectionLink).join("") +
  "</ul>" +
  '<a class="font-mono text-xs text-muted-foreground transition-colors hover:text-brand sm:hidden" href="/blog">blog</a>' +
  '<button class="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground h-9 w-9 relative" aria-label="Toggle theme">' +
  SUN +
  MOON +
  '<span class="sr-only">Toggle theme</span></button></nav></div>';

describe("the site bar", () => {
  it("lists the pages in order and marks the one the reader is on", () => {
    render(<Navbar />);
    const pages = screen.getByRole("navigation", { name: "Pages" });
    const links = within(pages).getAllByRole("link");

    expect(links.map((a) => a.textContent)).toEqual(TITLES);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(TITLES.map((t) => `/${t}`));
    expect(NAVLINKS.map((l) => l.title)).toEqual(TITLES);

    for (const link of links) {
      expect(link).toHaveClass("font-mono", "text-xs", "hover:text-brand");
      if (link.textContent === "blog") {
        expect(link).toHaveAttribute("aria-current", "page");
        expect(link).toHaveClass("text-brand");
        expect(link).not.toHaveClass("text-muted-foreground");
      } else {
        expect(link).not.toHaveAttribute("aria-current");
        expect(link).not.toHaveClass("text-brand");
        expect(link).toHaveClass("text-muted-foreground");
      }
    }
  });

  it("keeps its class and height, a hairline under it, and the theme toggle", () => {
    const { container } = render(<Navbar />);
    const bar = container.querySelector(".site-navbar");
    expect(bar).not.toBeNull();
    expect(bar).toHaveClass("h-14", "border-b", "sticky", "top-0");
    expect(screen.getByRole("button", { name: "Toggle theme" })).toBeInTheDocument();
  });

  it("takes its own classes and current page for a preview", () => {
    const { container } = render(<Navbar className="relative" current="/about" />);
    const bar = container.querySelector("header");
    expect(bar).toHaveClass("h-14", "border-b", "relative");
    expect(bar).not.toHaveClass("site-navbar", "sticky");
    expect(screen.getByRole("link", { name: "about" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "blog" })).not.toHaveAttribute("aria-current");
  });

  it("puts the round logo on the left, linking home", () => {
    render(<Navbar />);
    const logo = screen.getByRole("link", { name: "ttqteo, home" });
    expect(logo).toHaveAttribute("href", "/");
    expect(logo).toHaveClass("rounded-full");
    // The disc comes before the page links in the document.
    const all = screen.getAllByRole("link");
    expect(all[0]).toBe(logo);
  });

  it("opens the phone menu with the same links, the current one in brand", () => {
    render(<Navbar />);
    fireEvent.click(screen.getByRole("button", { name: "menu" }));

    const dialog = screen.getByRole("dialog");
    const menu = within(dialog).getByRole("navigation", { name: "Menu" });
    const links = within(menu).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(TITLES);

    for (const link of links) {
      expect(link).toHaveClass("font-serif", "font-light", "hover:text-brand");
      if (link.textContent === "blog") {
        expect(link).toHaveAttribute("aria-current", "page");
        expect(link).toHaveClass("text-brand");
      } else {
        expect(link).not.toHaveAttribute("aria-current");
        expect(link).not.toHaveClass("text-brand");
      }
    }
    // The sheet header is the same round logo.
    expect(within(dialog).getByRole("link", { name: "ttqteo, home" })).toHaveAttribute("href", "/");
  });

  it("reads the trigger in mono", () => {
    render(<Navbar />);
    expect(screen.getByRole("button", { name: "menu" })).toHaveClass("font-mono");
  });
});

describe("AvatarDisc", () => {
  it("is a link with the given address and label", () => {
    render(<AvatarDisc href="/somewhere" label="to somewhere" />);
    const disc = screen.getByRole("link", { name: "to somewhere" });
    expect(disc).toHaveAttribute("href", "/somewhere");
    expect(disc.querySelector("img")).not.toBeNull();
  });
});

describe("the footer", () => {
  it("is the signature on the left and the github and email links on the right", () => {
    const { container } = render(<Footer />);

    expect(screen.getByText(SIGNATURE)).toBeInTheDocument();
    expect(screen.getByText(SIGNATURE)).toHaveClass("font-mono", "text-xs");

    const github = screen.getByRole("link", { name: "github" });
    const email = screen.getByRole("link", { name: "email" });
    expect(github).toHaveAttribute("href", GITHUB_URL);
    expect(email).toHaveAttribute("href", `mailto:${EMAIL}`);
    expect(email).toHaveAttribute("href", "mailto:ttuquang282@gmail.com");
    for (const link of [github, email]) {
      expect(link).toHaveClass("font-mono", "min-h-11");
    }

    // One line under a hairline, and nothing of the old two columns.
    expect(container.querySelector("footer")).toHaveClass("border-t");
    expect(screen.queryByText(/keep it simple/i)).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});

describe("home keeps its section bar", () => {
  it("SceneBar renders the markup captured before the disc was shared", () => {
    expect(renderToStaticMarkup(<SceneBar />)).toBe(SCENEBAR_BEFORE);
  });
});
