import Link from "next/link";
import type { Publication } from "@/components/portfolio/PublicationList";
import { paperHref } from "@/data/papers";
import { brief, reviewLine } from "@/data/research";
import { Scene, SceneHead } from "./Scene";

const ROW =
  "reveal grid grid-cols-1 gap-x-12 gap-y-3 border-t border-border py-8 sm:grid-cols-[180px_minmax(0,1fr)]";
const GUTTER_LABEL = "font-mono text-xs tabular-nums text-muted-foreground sm:pt-2";

/**
 * Scene three: the research side. It opens with the question the work asks, so
 * the scene says something before any paper is accepted. Accepted papers
 * follow it.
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
      <div className={ROW}>
        <p className={GUTTER_LABEL}>{brief.years}</p>
        <div>
          <h3 className="font-serif text-[1.75rem] leading-tight sm:text-[1.875rem]">
            {brief.question}
          </h3>
          <p className="mt-4 max-w-[48ch] text-[17px] leading-relaxed text-ink-soft">
            {brief.body}
          </p>
          {reviewLine && (
            <p className="mt-5 font-mono text-xs text-muted-foreground">{reviewLine}</p>
          )}
        </div>
      </div>
      {entries.length > 0 && (
        <ul>
          {entries.map((entry) => (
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
                {entry.note && (
                  <p className="mt-4 max-w-[48ch] text-[17px] leading-relaxed text-ink-soft">
                    {entry.note}
                  </p>
                )}
              </div>
            </li>
          ))}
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
