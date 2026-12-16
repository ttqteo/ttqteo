import Link from "next/link";
import { GUTTER } from "@/components/portfolio/scenes/Scene";

/**
 * The frame of every public page that follows home's style: up to 1280px wide,
 * centered, with home's gutters, and 72px of air above the title at desktop.
 *
 * The class `page-frame` is what tells globals.css to drop the shell's 720px
 * column for the page (`body:has(.page-frame) main`), the same way
 * `.home-scenes` does for home. A page that does not use the frame, such as
 * /admin, keeps the shell as it was.
 */
export function PageFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={[
        "page-frame mx-auto w-full max-w-[1280px]",
        GUTTER,
        "pb-24 pt-10 sm:pt-14 lg:pt-[72px]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

/**
 * The opening of a page: a big light serif title, a mono count on its right
 * (under it when the line is too narrow), and one serif subtitle line.
 */
export function PageTitle({
  title,
  count,
  subtitle,
}: {
  title: React.ReactNode;
  count?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <header className="mb-10 sm:mb-12">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h1 className="font-serif text-scene font-light">{title}</h1>
        {count !== undefined && count !== null && count !== false && count !== "" && (
          <span className="font-mono text-[13px] text-muted-foreground">{count}</span>
        )}
      </div>
      {subtitle && (
        <p className="mt-5 max-w-[60ch] font-serif text-lg leading-snug text-ink-soft sm:text-xl">
          {subtitle}
        </p>
      )}
    </header>
  );
}

/** The way back: a mono `← label` link, at least 44px tall to press. */
export function BackLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center font-mono text-[13px] text-muted-foreground transition-colors hover:text-brand"
    >
      ← {children}
    </Link>
  );
}
