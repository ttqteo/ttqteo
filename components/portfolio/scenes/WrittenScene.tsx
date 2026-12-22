import Link from "next/link";
import type { GuideSeries } from "@/lib/guides";
import { WrittenRow } from "../WrittenRow";
import { Scene, SceneHead } from "./Scene";

export type WrittenEntry = {
  date: string;
  title: string;
  href: string;
};

/**
 * Scene six, titled Blog like the site's menu: the three most recent posts as
 * a list of titles, then one line with the series that have a chapter to read.
 * No excerpt and no tags: this is a doorway to /blog, not the index.
 */
export function WrittenScene({
  entries,
  total,
  series,
}: {
  entries: WrittenEntry[];
  total: number;
  series: GuideSeries[];
}) {
  return (
    <Scene id="blog" labelledBy="blog-title">
      <SceneHead
        id="blog-title"
        title="Blog"
        href="/blog"
        linkLabel={`see all ${total} →`}
      />
      <ul>
        {entries.map((entry) => (
          <WrittenRow
            key={entry.href}
            href={entry.href}
            meta={entry.date}
            title={entry.title}
            className="reveal"
          />
        ))}
      </ul>
      {series.length > 0 && (
        <p className="reveal flex flex-wrap items-center gap-x-6 border-t border-border pt-3 font-mono text-xs text-muted-foreground">
          <span>series</span>
          {series.map((s) => (
            <Link
              key={s.tag}
              href={`/series/${s.tag}`}
              className="inline-flex min-h-11 items-center transition-colors hover:text-brand"
            >
              {s.title} →
            </Link>
          ))}
        </p>
      )}
    </Scene>
  );
}
