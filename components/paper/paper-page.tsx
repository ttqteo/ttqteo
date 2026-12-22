"use client";

import { BackLink, PageFrame } from "@/components/page-frame";
import type { Publication } from "@/components/portfolio/PublicationList";
import type { Block, Chapter, Lang, PaperDetail } from "@/data/papers/types";
import { cn } from "@/lib/utils";
import { CopyCitation } from "./copy-citation";
import { DefectsFigure, SharesFigure, SourcesFigure, SwapFigure, VerdictsFigure } from "./figures";
import { PaperOutline } from "./paper-outline";
import { PipelineDiagram } from "./pipeline-diagram";
import { usePaperLang } from "./use-paper-lang";

const LANGS: { lang: Lang; label: string; name: string }[] = [
  { lang: "en", label: "EN", name: "English" },
  { lang: "vi", label: "VI", name: "Tiếng Việt" },
];

/**
 * The detail page of a paper. All copy comes from `detail` in both languages;
 * the title, the authors and the venue come from the publication entry.
 */
export function PaperPage({
  publication,
  detail,
}: {
  publication: Publication;
  detail: PaperDetail;
}) {
  const [lang, setLang] = usePaperLang(publication.id);

  return (
    <PageFrame className="!pt-6">
      <div lang={lang}>
        <div className="mb-4 flex items-center justify-between gap-4">
          <BackLink href="/research">{lang === "en" ? "research" : "nghiên cứu"}</BackLink>
          <LangSwitch lang={lang} onChange={setLang} />
        </div>

        <div className="grid grid-cols-1 gap-x-14 lg:grid-cols-[200px_minmax(0,1fr)]">
          <PaperOutline chapters={detail.chapters} lang={lang} />
          <article className="min-w-0">
            <PaperHeader publication={publication} detail={detail} lang={lang} />
            {detail.chapters.map((chapter, i) => (
              <ChapterSection key={chapter.id} chapter={chapter} number={i + 1} lang={lang} />
            ))}
          </article>
        </div>
      </div>
    </PageFrame>
  );
}

function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  return (
    <div role="group" aria-label={lang === "en" ? "Language" : "Ngôn ngữ"} className="flex border border-border">
      {LANGS.map((option) => (
        <button
          key={option.lang}
          type="button"
          lang={option.lang}
          aria-label={`${option.label}, ${option.name}`}
          aria-pressed={lang === option.lang}
          onClick={() => onChange(option.lang)}
          className={cn(
            "h-11 w-11 font-mono text-xs transition-colors",
            lang === option.lang
              ? "bg-inverse text-inverse-foreground dark:bg-foreground dark:text-background"
              : "text-muted-foreground hover:text-brand",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function PaperHeader({
  publication,
  detail,
  lang,
}: {
  publication: Publication;
  detail: PaperDetail;
  lang: Lang;
}) {
  return (
    <header className="pb-14 pt-8 lg:pt-0">
      <h1 lang="en" className="text-balance font-serif text-lane font-light">
        {publication.title}
      </h1>
      {publication.authors && (
        <p className="mt-5 text-muted-foreground">{publication.authors.join(", ")}</p>
      )}
      <p className="mt-6 max-w-[62ch] font-serif text-lg leading-relaxed text-ink-soft sm:text-xl sm:leading-relaxed">
        {detail.summary[lang]}
      </p>
      {detail.notice && <p className="mt-4 text-sm text-muted-foreground">{detail.notice[lang]}</p>}
      <dl className="mt-10 grid gap-px border border-border bg-border sm:grid-cols-2">
        {detail.cards.map((card) => (
          <div key={card.label.en} className="bg-background p-5">
            <dt className="font-mono text-xs text-muted-foreground">{card.label[lang]}</dt>
            <dd className="mt-2 font-serif text-lg leading-snug">{card.value[lang]}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

function ChapterSection({ chapter, number, lang }: { chapter: Chapter; number: number; lang: Lang }) {
  const titleId = `${chapter.id}-title`;
  return (
    <section
      id={chapter.id}
      aria-labelledby={titleId}
      className="scroll-mt-[104px] border-t border-border py-12 lg:scroll-mt-14 [.is-admin_&]:scroll-mt-[140px]"
    >
      <h2 id={titleId} className="font-serif text-[1.75rem] font-light leading-tight sm:text-[2.125rem]">
        {number}. {chapter.title[lang]}
      </h2>
      <p className="mt-3 max-w-[60ch] font-serif text-lg leading-snug text-muted-foreground">
        {chapter.summary[lang]}
      </p>
      <div className="mt-7 space-y-5">
        {chapter.blocks.map((block, i) => (
          <BlockView key={i} block={block} lang={lang} />
        ))}
      </div>
    </section>
  );
}

function BlockView({ block, lang }: { block: Block; lang: Lang }) {
  switch (block.kind) {
    case "text":
      return <p className="max-w-[68ch] leading-relaxed text-ink-soft">{block.text[lang]}</p>;
    case "list":
      return (
        <ul className="max-w-[68ch] list-disc space-y-3 pl-5 leading-relaxed text-ink-soft marker:text-brand">
          {block.items.map((item) => (
            <li key={item.en}>{item[lang]}</li>
          ))}
        </ul>
      );
    case "table":
      return (
        <table className="w-full table-fixed border-collapse text-left text-sm leading-relaxed">
          <thead>
            <tr>
              {block.head.map((cell) => (
                <th key={cell.en} scope="col" className="py-2 pr-3 align-bottom font-mono text-xs font-normal text-muted-foreground">
                  {cell[lang]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map(([name, ...cells]) => (
              <tr key={name.en} className="border-t border-border align-top">
                <th scope="row" className="py-3 pr-3 font-medium">{name[lang]}</th>
                {cells.map((cell) => (
                  <td key={cell.en} className="py-3 pr-3 text-ink-soft">{cell[lang]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "pipeline":
      return <PipelineDiagram steps={block.steps} lang={lang} />;
    case "sources":
      return <SourcesFigure block={block} lang={lang} />;
    case "swap":
      return <SwapFigure block={block} lang={lang} />;
    case "verdicts":
      return <VerdictsFigure block={block} lang={lang} />;
    case "defects":
      return <DefectsFigure block={block} lang={lang} />;
    case "shares":
      return <SharesFigure block={block} lang={lang} />;
    case "citation":
      return <CopyCitation bibtex={block.bibtex} lang={lang} />;
  }
}
