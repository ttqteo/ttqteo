import Link from "next/link";

/** Horizontal rhythm every scene shares: 20 / 40 / 56px gutters. */
export const GUTTER = "px-5 sm:px-10 lg:px-14";

/**
 * A full-bleed band with a hairline above it. Scenes are separated by that
 * rule and nothing else — no cards, no boxes.
 */
export function Scene({
  id,
  labelledBy,
  className = "",
  children,
}: {
  id?: string;
  labelledBy?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={`border-t border-border ${GUTTER} scroll-mt-20 pb-6 pt-16 sm:pt-20 lg:pt-[6.5rem] ${className}`}
    >
      {children}
    </section>
  );
}

/**
 * The scene title with its way out on the right: "Built → see all 14".
 * `href` is omitted on Experience, which has nowhere further to go.
 */
export function SceneHead({
  id,
  title,
  href,
  linkLabel,
}: {
  id: string;
  title: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 sm:mb-12">
      <h2 id={id} className="font-serif text-scene font-light">
        {title}
      </h2>
      {href && linkLabel && (
        <Link
          href={href}
          className="inline-flex min-h-11 items-end font-mono text-[13px] text-muted-foreground transition-colors hover:text-brand"
        >
          {linkLabel}
        </Link>
      )}
    </div>
  );
}
