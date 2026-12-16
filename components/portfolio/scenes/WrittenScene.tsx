import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Scene, SceneHead } from "./Scene";

export type WrittenEntry = {
  date: string;
  title: string;
  href: string;
};

/**
 * Scene six: the three most recent posts, as a list of titles and nothing
 * else. No excerpt and no tags — this is a doorway to /blog, not the index.
 */
export function WrittenScene({
  entries,
  total,
}: {
  entries: WrittenEntry[];
  total: number;
}) {
  return (
    <Scene id="written" labelledBy="written-title">
      <SceneHead
        id="written-title"
        title="Written"
        href="/blog"
        linkLabel={`see all ${total} →`}
      />
      <ul>
        {entries.map((entry) => (
          <li key={entry.href} className="reveal border-t border-border">
            <Link
              href={entry.href}
              className="group grid grid-cols-1 items-baseline gap-x-12 gap-y-1 py-5 sm:grid-cols-[180px_minmax(0,1fr)_24px]"
            >
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {entry.date}
              </span>
              <span className="font-serif text-xl leading-snug transition-colors group-hover:text-brand sm:text-[1.75rem]">
                {entry.title}
              </span>
              <ArrowRight
                className="hidden h-4 w-4 text-muted-foreground transition-colors group-hover:text-brand sm:block"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </Scene>
  );
}
