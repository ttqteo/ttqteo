import { AvatarDisc } from "@/components/portfolio/AvatarDisc";
import { GUTTER } from "@/components/portfolio/scenes/Scene";
import { ModeToggle } from "@/components/theme-toggle";
import { SheetClose } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import Anchor from "./anchor";
import { SheetLeftbar } from "./sheet-leftbar";

export const NAVLINKS = [
  { title: "projects", href: "/projects" },
  { title: "blog", href: "/blog" },
  { title: "research", href: "/research" },
  { title: "about", href: "/about" },
];

/**
 * The bar of every page but home, in home's own style (SceneBar): the round
 * logo on the left, the pages in small mono type on the right, then the
 * theme toggle and, on a phone, the menu.
 *
 * It stays a server component. Only `Anchor`, which reads the pathname to mark
 * the current page, is a client part.
 *
 * The preview of the writing page draws it too: `className` replaces the
 * classes that place it on a public page, and `current` names the page to
 * mark in place of the pathname.
 */
export function Navbar({ className, current }: { className?: string; current?: string }) {
  return (
    // `site-navbar` lets globals.css push it below the admin toolbar; keeping
    // this a static server component is what makes the shell prerenderable.
    // `h-14` is the height the reader's sticky rail (`top-16`) counts on.
    <header
      className={
        className === undefined
          ? "site-navbar w-full border-b h-14 sticky top-0 z-50 bg-background"
          : cn("w-full border-b h-14 bg-background", className)
      }
    >
      <div className={`${GUTTER} flex h-full items-center justify-between gap-4`}>
        <Logo />

        <div className="flex items-center gap-5">
          <nav aria-label="Pages" className="hidden items-center gap-5 md:flex">
            <NavMenu current={current} />
          </nav>
          <div className="flex items-center gap-1">
            {/* An HTML post puts its like button here (NavbarLikeButton). */}
            <span data-post-actions className="contents" />
            <ModeToggle />
            <SheetLeftbar />
          </div>
        </div>
      </div>
    </header>
  );
}

/** The round logo, pointing home. The phone menu's sheet header uses it too. */
export function Logo() {
  return <AvatarDisc href="/" label="ttqteo, home" />;
}

export function NavMenu({ isSheet = false, current }: { isSheet?: boolean; current?: string }) {
  return (
    <>
      {NAVLINKS.map((item) => {
        const Comp = (
          <Anchor
            key={item.title + item.href}
            activeClassName="text-brand"
            absolute
            currentPath={current}
            className={
              isSheet
                ? "font-serif text-3xl font-light text-foreground transition-colors hover:text-brand"
                : "inline-flex min-h-11 items-center font-mono text-xs text-muted-foreground transition-colors hover:text-brand"
            }
            href={item.href}
          >
            {item.title}
          </Anchor>
        );
        return isSheet ? (
          <SheetClose key={item.title + item.href} asChild>
            {Comp}
          </SheetClose>
        ) : (
          Comp
        );
      })}
    </>
  );
}
