import type { ComponentType } from "react";
import Link from "next/link";
import { ProofDrawing } from "@/components/paper/drawings";
import type { Publication } from "@/components/portfolio/PublicationList";
import { getPaperDetail, paperHref } from "@/data/papers";
import { Scene, SceneHead } from "./Scene";

const ROW =
  "reveal grid grid-cols-1 gap-x-12 gap-y-3 border-t border-border py-8 sm:grid-cols-[180px_minmax(0,1fr)]";
const GUTTER_LABEL = "font-mono text-xs tabular-nums text-muted-foreground sm:pt-2";

/** A picture of what a paper is about, by publication id. */
const PICTURES: Record<string, ComponentType<{ className?: string }>> = {
  "aamas2027-findings": ProofDrawing,
};

/**
 * The research side: the accepted papers. A paper with a detail page is
 * described by that page's intro, in plain words; its abstract is on /research.
 */
export function ResearchScene({ entries }: { entries: Publication[] }) {
  return (
    <Scene id="research" labelledBy="research-title">
      <SceneHead
        id="research-title"
        title="Research"
        href="/research"
        linkLabel="see all →"
      />
      {entries.length > 0 && (
        <ul>
          {entries.map((entry) => {
            const Picture = PICTURES[entry.id];
            return (
            <li key={entry.id} className={ROW}>
              <p className={GUTTER_LABEL}>{entry.year}</p>
              <div>
                <h3 className="font-serif text-[1.75rem] leading-tight sm:text-[1.875rem]">
                  <PaperTitle entry={entry} />
                </h3>
                <p className="mt-1.5 font-mono text-xs uppercase tracking-[0.1em] text-brand">
                  {entry.status ? `${entry.status} · ` : ""}
                  {entry.venue}
                </p>
                <div className="mt-4 grid items-start gap-x-16 gap-y-8 xl:grid-cols-[minmax(0,48ch)_minmax(0,1fr)]">
                  <p className="max-w-[48ch] text-[17px] leading-relaxed text-ink-soft">
                    {getPaperDetail(entry.id)?.intro.en ?? entry.note}
                  </p>
                  {Picture && <Picture className="w-full max-w-[30rem] text-foreground xl:justify-self-end" />}
                </div>
              </div>
            </li>
            );
          })}
        </ul>
      )}
    </Scene>
  );
}

function PaperTitle({ entry }: { entry: Publication }) {
  const href = paperHref(entry.id);
  if (!href) return entry.title;
  return (
    <Link href={href} className="transition-colors hover:text-brand">
      {entry.title}
    </Link>
  );
}
