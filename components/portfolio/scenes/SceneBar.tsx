import { AvatarDisc } from "@/components/portfolio/AvatarDisc";
import { ModeToggle } from "@/components/theme-toggle";
import Link from "next/link";

/**
 * A thin bar, not a navbar. The homepage hides the site navbar (globals.css)
 * because its own sections are the navigation; the links here jump down the
 * page, and the avatar (AvatarDisc) is the anchor back to the top.
 *
 * The full site menu is still one click away on every other page.
 */
const SECTIONS = [
  { id: "experience", label: "experience" },
  { id: "built", label: "built" },
  { id: "research", label: "research" },
  { id: "written", label: "written" },
  { id: "contact", label: "contact" },
];

export function SceneBar() {
  return (
    <div className="sticky top-0 z-20 flex items-center justify-between gap-4 bg-background/95 px-5 py-3 backdrop-blur-sm sm:px-10 lg:px-14">
      <AvatarDisc href="#top" label="ttqteo, back to top" />

      <nav aria-label="Sections" className="flex items-center gap-1 sm:gap-5">
        <ul className="hidden items-center gap-5 sm:flex">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <Link
                href={`#${s.id}`}
                className="font-mono text-xs text-muted-foreground transition-colors hover:text-brand"
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
        {/* Below `sm` the five links would wrap into the name, so the bar keeps
            only the way out of the page. */}
        <Link
          href="/blog"
          className="font-mono text-xs text-muted-foreground transition-colors hover:text-brand sm:hidden"
        >
          blog
        </Link>
        <ModeToggle />
      </nav>
    </div>
  );
}
