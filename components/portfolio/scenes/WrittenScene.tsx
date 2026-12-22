import Link from "next/link";
import { GUIDE_SERIES } from "@/lib/guides";
import { WrittenRow } from "../WrittenRow";
import { Scene, SceneHead } from "./Scene";

export type WrittenEntry = {
  date: string;
  title: string;
  href: string;
};

/**
 * Scene six, titled Blog like the site's menu: the three most recent posts as
 * a list of titles, then one line with the series. No excerpt and no tags:
 * this is a doorway to /blog, not the index.
 */
export function WrittenScene({
  entries,
  total,
}: {
  entries: WrittenEntry[];
  total: number;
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
      <p className="reveal flex flex-wrap items-center gap-x-6 border-t border-border pt-3 font-mono text-xs text-muted-foreground">
        <span>series</span>
        {GUIDE_SERIES.map((series) => (
          <Link
            key={series.tag}
            href={`/series/${series.tag}`}
            className="inline-flex min-h-11 items-center transition-colors hover:text-brand"
          >
            {series.title} →
          </Link>
        ))}
      </p>
    </Scene>
  );
}
