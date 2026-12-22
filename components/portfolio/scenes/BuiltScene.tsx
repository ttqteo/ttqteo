import type { IndexEntry } from "@/components/portfolio/IndexTable";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Scene, SceneHead } from "./Scene";

/**
 * Scene five: three projects, one band each.
 *
 * `tagline` rather than `description`: the index on /projects wants the full
 * paragraph, this page wants the one line that says what the thing is. The
 * stack sits on its own quiet panel at the right so the eye can skim either
 * the names or the technologies without reading both.
 */
export function BuiltScene({
  entries,
  total,
}: {
  entries: IndexEntry[];
  total: number;
}) {
  return (
    <Scene id="built" labelledBy="built-title">
      <SceneHead
        id="built-title"
        title="Built"
        href="/projects"
        linkLabel={`see all ${total} →`}
      />
      <ul className="flex flex-col gap-5">
        {entries.map((entry, i) => (
          <li key={entry.title} className="reveal">
            <ProjectBand entry={entry} index={i + 1} />
          </li>
        ))}
      </ul>
    </Scene>
  );
}

function ProjectBand({ entry, index }: { entry: IndexEntry; index: number }) {
  const stack = entry.stack ?? [];
  const body = (
    <div className="grid items-stretch gap-0 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="py-8 pr-0 sm:py-9 sm:pr-10">
        <p className="font-mono text-xs tabular-nums text-brand">
          {String(index).padStart(2, "0")} / {entry.year}
        </p>
        <h3 className="mt-3 font-serif text-[2rem] leading-tight tracking-tight sm:text-[2.625rem]">
          {entry.title}
        </h3>
        <p className="mt-3 max-w-[40ch] text-[17px] leading-relaxed text-ink-soft">
          {entry.tagline ?? entry.description}
        </p>
        <span className="mt-6 inline-flex items-center gap-2 border-b border-foreground pb-[3px] font-mono text-xs">
          {entry.urlLabel}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      {stack.length > 0 && (
        <div className="flex flex-col justify-end gap-2.5 bg-panel px-6 py-8 sm:px-10 sm:py-9">
          {stack.map((s) => (
            <span
              key={s}
              className="block border-b border-border pb-2 font-mono text-[13px] text-ink-soft"
            >
              {s}
            </span>
          ))}
          {entry.metric && (
            <span className="block pt-1 font-mono text-[13px] text-muted-foreground">
              {entry.metric}
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (entry.external) {
    return (
      <a
        href={entry.href}
        target="_blank"
        rel="noopener noreferrer"
        className="block"
      >
        {body}
      </a>
    );
  }
  return (
    <Link href={entry.href} className="block">
      {body}
    </Link>
  );
}
