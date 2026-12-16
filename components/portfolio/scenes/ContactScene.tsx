import { ArrowUpRight } from "lucide-react";
import { EMAIL, GITHUB_URL, LINKEDIN_URL, SIGNATURE } from "@/data/contact";
import { GUTTER } from "./Scene";

/**
 * Scene seven: the page ends on the one action it wants.
 *
 * This replaces the shared site footer on the homepage (globals.css hides it
 * there), so it carries the links and the version line that footer carries.
 * The address is set large on purpose: it is the only thing asked of a
 * visitor, and it is also how anyone gets the CV, which is not published here.
 *
 * `reveal` is the fade-in on scroll, which only works under home's
 * `RevealRoot`. A page without that root (/about) passes `reveal={false}`, or
 * the elements would stay hidden.
 */
export function ContactScene({ reveal = true }: { reveal?: boolean }) {
  const fade = reveal ? "reveal " : "";
  return (
    <footer
      id="contact"
      aria-labelledby="contact-title"
      className={`mt-14 scroll-mt-20 bg-inverse text-inverse-foreground ${GUTTER} pb-14 pt-20 sm:pt-24`}
    >
      <h2 id="contact-title" className={`${fade}font-serif text-hail font-light`}>
        Say hello
      </h2>
      <p className={`${fade}mt-6 max-w-[30ch] text-lg text-inverse-foreground/70`}>
        Open to backend and platform roles. Happy to send the CV on request.
      </p>
      <a
        href={`mailto:${EMAIL}`}
        className={`${fade}mt-8 inline-flex items-center gap-3 border-b border-inverse-foreground/40 pb-2 font-mono text-mailto transition-colors hover:border-inverse-foreground`}
      >
        {EMAIL}
        <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
      </a>

      <div className="mt-16 flex flex-wrap items-center justify-between gap-5 border-t border-inverse-foreground/15 pt-6">
        <p className="font-mono text-xs text-inverse-foreground/60">{SIGNATURE}</p>
        <div className="flex gap-6">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-mono text-xs text-inverse-foreground/70 transition-colors hover:text-inverse-foreground"
          >
            github/ttqteo
          </a>
          <a
            href={LINKEDIN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-mono text-xs text-inverse-foreground/70 transition-colors hover:text-inverse-foreground"
          >
            linkedin/ttqteo
          </a>
        </div>
      </div>
    </footer>
  );
}
