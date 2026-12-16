import { ArrowRight } from "lucide-react";
import Link from "next/link";

/**
 * One row of a list: a 180px mono column on the left (a date, a count, a
 * chapter number), a serif title, an arrow, a hairline on top. It started as
 * the row of home's Written scene and is now the row of every list on the
 * site, so a page never restyles its own.
 *
 * `description` is an optional second line under the title, in serif ink-soft.
 * It stays that colour on hover: only the title turns orange.
 * `className` goes on the `li` (home passes `reveal`).
 */
export function WrittenRow({
  href,
  meta,
  title,
  description,
  className,
}: {
  href: string;
  meta: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
}) {
  const titleClass =
    "font-serif text-xl leading-snug transition-colors group-hover:text-brand sm:text-[1.75rem]";
  return (
    <li className={[className, "border-t border-border"].filter(Boolean).join(" ")}>
      <Link
        href={href}
        className="group grid grid-cols-1 items-baseline gap-x-12 gap-y-1 py-5 sm:grid-cols-[180px_minmax(0,1fr)_24px]"
      >
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {meta}
        </span>
        {description ? (
          <span className="min-w-0">
            <span className={`${titleClass} block`}>{title}</span>
            <span className="mt-1 block font-serif text-base leading-snug text-ink-soft sm:text-lg">
              {description}
            </span>
          </span>
        ) : (
          <span className={titleClass}>{title}</span>
        )}
        <ArrowRight
          className="hidden h-4 w-4 text-muted-foreground transition-colors group-hover:text-brand sm:block"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}
