import { EMAIL, GITHUB_URL, SIGNATURE } from "@/data/contact";
import { GUTTER } from "@/components/portfolio/scenes/Scene";

const LINK =
  "inline-flex min-h-11 items-center font-mono text-xs text-muted-foreground transition-colors hover:text-brand";

/**
 * One thin line under a hairline: the signature on the left, the two ways to
 * reach the owner on the right. Home and /about end in their own contact
 * scene, which carries the same line, and hide this one (globals.css).
 */
export function Footer() {
  return (
    <footer className="border-t border-border focus-mode-hidden">
      <div
        className={`${GUTTER} flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2`}
      >
        <p className="font-mono text-xs text-muted-foreground">{SIGNATURE}</p>
        <div className="flex gap-5">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK}
          >
            github
          </a>
          <a href={`mailto:${EMAIL}`} className={LINK}>
            email
          </a>
        </div>
      </div>
    </footer>
  );
}
