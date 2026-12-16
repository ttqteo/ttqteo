import { lanes } from "@/data/experience";
import Link from "next/link";

/**
 * Scene two: the two sides, side by side and the same size.
 *
 * The split is the point of the page — engineer on the left, researcher on
 * the right, each with its own way onward — so neither column is allowed to
 * look like the main one and the other an aside. Equal columns, one hairline
 * between them, the same type at the same size in both.
 *
 * On a phone they stack and the divider becomes the rule above each.
 */
export function Diptych() {
  return (
    <section
      aria-label="What I do"
      className="grid border-t border-border sm:grid-cols-2"
    >
      {lanes.map((lane, i) => (
        <div
          key={lane.id}
          className={[
            "reveal px-5 py-12 sm:px-10 sm:py-16 lg:px-14 lg:py-[4.5rem]",
            // The divider is vertical once the columns sit side by side, and
            // horizontal while they are stacked.
            i === 0
              ? "sm:border-r sm:border-border"
              : "border-t border-border sm:border-t-0",
          ].join(" ")}
          style={{ transitionDelay: `${i * 110}ms` }}
        >
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-brand">
            {lane.label}
          </p>
          <h2 className="mt-5 max-w-[14ch] font-serif text-lane sm:mt-7">
            {lane.headline}
          </h2>
          <p className="mt-5 max-w-[32ch] text-[17px] leading-relaxed text-ink-soft sm:mt-6">
            {lane.body}
          </p>
          <p className="mt-6 whitespace-pre-line font-mono text-xs leading-loose text-muted-foreground sm:mt-7">
            {lane.meta}
          </p>
          <Link
            href={lane.href}
            className="mt-5 inline-flex min-h-11 items-center border-b border-brand font-mono text-xs text-brand"
          >
            {lane.cta}
          </Link>
        </div>
      ))}
    </section>
  );
}
