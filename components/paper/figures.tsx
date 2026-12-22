import type { ReactNode } from "react";
import { ArrowDown, ArrowDownUp, Bot, Check, Code2, Minus, X } from "lucide-react";
import type { Block, Lang, Text, Tone } from "@/data/papers/types";
import { cn } from "@/lib/utils";

type Figure<K extends Block["kind"]> = Extract<Block, { kind: K }>;

const LABEL = "font-mono text-xs text-muted-foreground";
const BOX = "border border-muted-foreground/50 bg-background px-3 py-2.5 text-sm leading-snug";
const MARKED = "border-brand text-brand";
const DOWN = "mx-auto my-2 h-4 w-4 text-muted-foreground";

function Frame({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="border border-border bg-panel p-4 sm:p-5">
      {children}
      <figcaption className="mt-5 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}

/** Several causes that all end in one number, the first one being the question. */
export function SourcesFigure({ block, lang }: { block: Figure<"sources">; lang: Lang }) {
  const count = block.parts.length;
  return (
    <Frame caption={block.caption[lang]}>
      <div className="grid items-stretch md:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)]">
        <ul className="grid auto-rows-fr gap-2">
          {block.parts.map((part, i) => (
            <li key={part.en} className={cn(BOX, "flex items-center", i === 0 && MARKED)}>
              {part[lang]}
            </li>
          ))}
        </ul>
        <ArrowDown aria-hidden className={cn(DOWN, "md:hidden")} />
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="hidden h-full w-full md:block"
          fill="none"
        >
          {block.parts.map((part, i) => {
            const y = ((i + 0.5) / count) * 100;
            return (
              <path
                key={part.en}
                d={`M0 ${y} C50 ${y} 50 50 100 50`}
                vectorEffect="non-scaling-stroke"
                strokeWidth={i === 0 ? 2 : 1}
                className={i === 0 ? "stroke-brand" : "stroke-muted-foreground/60"}
              />
            );
          })}
        </svg>
        <div className={cn(BOX, "flex items-center justify-center py-6 text-center font-serif text-xl")}>
          {block.total[lang]}
        </div>
      </div>
    </Frame>
  );
}

/** One card per role: the LLM on top, the code that can take its place below. */
export function SwapFigure({ block, lang }: { block: Figure<"swap">; lang: Lang }) {
  return (
    <Frame caption={block.caption[lang]}>
      <ul className="grid gap-8 md:grid-cols-3 md:gap-4">
        {block.roles.map((role) => (
          <li key={role.name.en} className="grid content-start md:row-span-4 md:grid-rows-subgrid md:gap-0">
            <div className="pb-3">
              <h3 className="font-serif text-xl">{role.name[lang]}</h3>
              <p className="mt-1 text-sm leading-snug text-muted-foreground">{role.job[lang]}</p>
            </div>
            <div className={cn(BOX, "border-brand")}>
              <p className="flex items-center gap-2 font-mono text-xs text-brand">
                <Bot aria-hidden className="h-4 w-4 shrink-0" />
                {block.llm[lang]}
              </p>
              <p className="mt-2">{role.llm[lang]}</p>
            </div>
            <ArrowDownUp aria-hidden className={DOWN} />
            <div className={BOX}>
              <p className={cn(LABEL, "flex items-center gap-2")}>
                <Code2 aria-hidden className="h-4 w-4 shrink-0" />
                {block.code[lang]}
              </p>
              <p className="mt-2">{role.code[lang]}</p>
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  );
}

const OUTCOME = {
  triggers: { Icon: Check, text: { en: "Triggers", vi: "Kích hoạt lỗi" } },
  silent: { Icon: X, text: { en: "Does not trigger", vi: "Không kích hoạt" } },
  any: { Icon: Minus, text: { en: "Either result", vi: "Kết quả nào cũng vậy" } },
} satisfies Record<string, { Icon: typeof Check; text: Text }>;

/** What the oracle says for each pair of outcomes. */
export function VerdictsFigure({ block, lang }: { block: Figure<"verdicts">; lang: Lang }) {
  return (
    <Frame caption={block.caption[lang]}>
      <table className="w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-2 text-left text-sm leading-snug">
        <thead>
          <tr>
            {block.head.map((cell) => (
              <th key={cell.en} scope="col" className={cn(LABEL, "px-2 pb-1 align-bottom font-normal sm:px-3")}>
                {cell[lang]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => {
            const edge = row.proof ? "border-brand" : "border-muted-foreground/50";
            const cell = cn("border-y bg-background px-2 py-3 align-top sm:px-3", edge);
            return (
              <tr key={row.verdict.en}>
                {[row.vulnerable, row.patched].map((outcome, i) => {
                  const { Icon, text } = OUTCOME[outcome];
                  return (
                    <td key={i} className={cn(cell, i === 0 && "border-l")}>
                      <span className="flex flex-col gap-1.5 sm:flex-row sm:gap-2">
                        <Icon aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                        {text[lang]}
                      </span>
                    </td>
                  );
                })}
                <td className={cn(cell, "border-r")}>
                  <span className={cn("block font-medium", row.proof && "text-brand")}>{row.verdict[lang]}</span>
                  <span className="mt-1 block text-muted-foreground">{row.why[lang]}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Frame>
  );
}

const TONE: Record<Tone, string> = {
  strong: "bg-brand",
  soft: "bg-brand/45",
  plain: "bg-foreground/35",
  out: "border border-dashed border-muted-foreground",
};

/** Wholes split into parts. The list under each bar carries every number. */
export function SharesFigure({ block, lang }: { block: Figure<"shares">; lang: Lang }) {
  return (
    <Frame caption={block.caption[lang]}>
      <div className="space-y-10">
        {block.bars.map((bar) => (
          <div key={bar.title.en}>
            <h3 className="font-serif text-xl">{bar.title[lang]}</h3>
            <div aria-hidden className="mt-4 flex h-9 gap-0.5">
              {bar.parts.map((part) => (
                <span key={part.label.en} className={TONE[part.tone]} style={{ flex: `${part.value} 1 0%` }} />
              ))}
            </div>
            <ul className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {bar.parts.map((part) => (
                <li key={part.label.en} className="grid grid-cols-[0.75rem_2.25rem_minmax(0,1fr)] gap-x-2 text-sm leading-snug">
                  <span aria-hidden className={cn("mt-2 h-3 w-3", TONE[part.tone])} />
                  <span className="font-serif text-2xl leading-tight">{part.value}</span>
                  <span className="pt-1.5">
                    {part.label[lang]}
                    {part.note && <span className="mt-1 block text-muted-foreground">{part.note[lang]}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Frame>
  );
}

/** The two defects side by side: what goes in, and what it reaches. */
export function DefectsFigure({ block, lang }: { block: Figure<"defects">; lang: Lang }) {
  const { pollution, traversal } = block;
  return (
    <Frame caption={block.caption[lang]}>
      <div className="grid gap-10 md:grid-cols-2 md:gap-6">
        <div>
          <h3 className="font-serif text-xl">Prototype pollution</h3>
          <p className={cn(LABEL, "mb-2 mt-4")}>{pollution.input[lang]}</p>
          <code className={cn(BOX, "block text-center font-mono")}>__proto__</code>
          <ArrowDown aria-hidden className={DOWN} />
          <p className={cn(BOX, MARKED, "text-center")}>{pollution.target[lang]}</p>
          <svg aria-hidden viewBox="0 0 120 24" preserveAspectRatio="none" className="h-8 w-full" fill="none">
            {[20, 60, 100].map((x) => (
              <path key={x} d={`M60 0 C60 14 ${x} 10 ${x} 24`} vectorEffect="non-scaling-stroke" className="stroke-brand" />
            ))}
          </svg>
          <div className="grid grid-cols-3 gap-2">
            {["a", "b", "c"].map((name) => (
              <code key={name} className={cn(BOX, "px-1 text-center font-mono")}>
                {name}
              </code>
            ))}
          </div>
          <p className="mt-2 text-center text-sm text-muted-foreground">{pollution.effect[lang]}</p>
        </div>
        <div>
          <h3 className="font-serif text-xl">Path traversal</h3>
          <p className={cn(LABEL, "mb-2 mt-4")}>{traversal.input[lang]}</p>
          <code className={cn(BOX, "block text-center font-mono")}>../secret.txt</code>
          <ArrowDown aria-hidden className={DOWN} />
          <div className="border border-muted-foreground/50 p-3">
            <code className={cn(BOX, MARKED, "block text-center font-mono")}>secret.txt</code>
            <div className="mt-3 border border-dashed border-muted-foreground/60 p-3">
              <p className={LABEL}>{traversal.folder[lang]}</p>
              <code className={cn(BOX, "mt-2 block text-center font-mono")}>photo.png</code>
            </div>
          </div>
          <p className="mt-2 text-center text-sm text-muted-foreground">{traversal.effect[lang]}</p>
        </div>
      </div>
    </Frame>
  );
}
