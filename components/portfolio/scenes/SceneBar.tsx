import { ModeToggle } from "@/components/theme-toggle";
import Image from "next/image";
import Link from "next/link";

/**
 * A thin bar, not a navbar. The homepage hides the site navbar (globals.css)
 * because its own sections are the navigation; the links here jump down the
 * page, and the avatar is the anchor back to the top. It is a face and not the
 * name because the name is already on screen at poster size right below.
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
      {/* The drawing is black on transparent, so it keeps a white disc in both
          themes. The scale crops the empty margin around the face. */}
      <Link
        href="#top"
        aria-label="ttqteo, back to top"
        className="block size-9 shrink-0 overflow-hidden rounded-full bg-white ring-1 ring-border transition-shadow hover:ring-brand"
      >
        <Image
          src="/images/avatar.png"
          width={36}
          height={36}
          alt=""
          className="size-full scale-[1.3]"
          priority
        />
      </Link>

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
