"use client";

import { useState } from "react";
import { ArrowDown, Check, Minus, X } from "lucide-react";
import type { Block, Lang, Text, Tone } from "@/data/papers/types";
import { cn } from "@/lib/utils";
import { Stage, after } from "./stage";

type Figure<K extends Block["kind"]> = Extract<Block, { kind: K }>;

const LABEL = "font-mono text-xs text-muted-foreground";
const BOX = "border border-foreground/30 px-3 py-3 text-sm leading-snug";
/** Red is for the one part of a figure that carries its point. */
const HOT = "border-2 border-brand text-brand";
const DOWN = "mx-auto my-2 h-4 w-4 text-foreground";

/** Several causes that all end in one number, the first one being the question. */
export function SourcesFigure({ block, lang }: { block: Figure<"sources">; lang: Lang }) {
  const count = block.parts.length;
  const lines = (marked: boolean) =>
    block.parts.map((part, i) => {
      const y = ((i + 0.5) / count) * 100;
      return (
        (i === 0) === marked && (
          <path
            key={part.en}
            d={`M0 ${y} C50 ${y} 50 50 100 50`}
            vectorEffect="non-scaling-stroke"
            strokeWidth={marked ? 2.5 : 1}
            className={marked ? "stroke-brand" : "stroke-foreground/40"}
          />
        )
      );
    });
  const svg = { viewBox: "0 0 100 100", preserveAspectRatio: "none", fill: "none" } as const;

  return (
    <Stage caption={block.caption[lang]}>
      <div className="grid items-stretch md:grid-cols-[auto_minmax(6rem,1fr)_minmax(0,18rem)]">
        <ul className="grid auto-rows-fr">
          {block.parts.map((part, i) => (
            <li
              key={part.en}
              style={after(i * 110)}
              className={cn("fx-rise flex items-center py-2 font-serif text-2xl leading-tight md:pr-5", i === 0 && "text-brand")}
            >
              {part[lang]}
            </li>
          ))}
        </ul>
        <ArrowDown aria-hidden className={cn(DOWN, "mx-0 md:hidden")} />
        <div aria-hidden className="relative hidden md:block">
          <svg {...svg} style={after(450)} className="fx-draw-right absolute inset-0 h-full w-full">
            {lines(false)}
          </svg>
          <svg
            {...svg}
            style={after(950)}
            className="fx-draw-right absolute inset-0 h-full w-full overflow-visible"
          >
            {lines(true)}
          </svg>
        </div>
        <div className="flex items-center">
          <p
            style={after(1450)}
            className="fx-rise font-serif text-4xl font-light leading-[1.05] md:pl-5 md:text-5xl"
          >
            {block.total[lang]}
          </p>
        </div>
      </div>
    </Stage>
  );
}

const SWAP: Text = { en: "Swap", vi: "Đổi" };

function Option({ label, text, state }: { label: string; text: string; state: "used" | "waiting" | "replaced" }) {
  return (
    <div className="border-t border-foreground/25 py-4">
      <p className={LABEL}>{label}</p>
      <p
        className={cn(
          "mt-1.5 leading-snug transition-colors duration-500",
          state !== "used" && "text-muted-foreground",
          state === "replaced" && "line-through decoration-brand decoration-2",
        )}
      >
        {text}
      </p>
    </div>
  );
}

/**
 * One column per role: what the LLM does, and the code that can take its place.
 * The button strikes one out for the other, as an experiment does.
 */
export function SwapFigure({ block, lang }: { block: Figure<"swap">; lang: Lang }) {
  const [swapped, setSwapped] = useState<string[]>([]);
  return (
    <Stage caption={block.caption[lang]}>
      <ul className="grid gap-10 md:grid-cols-3 md:gap-8">
        {block.roles.map((role, i) => {
          const code = swapped.includes(role.name.en);
          return (
            <li
              key={role.name.en}
              style={after(i * 160)}
              className="fx-rise grid content-start md:row-span-4 md:grid-rows-subgrid md:gap-0"
            >
              <div className="pb-4">
                <h3 className="font-serif text-2xl">{role.name[lang]}</h3>
                <p className="mt-1 text-sm leading-snug text-muted-foreground">{role.job[lang]}</p>
              </div>
              <Option label={block.llm[lang]} text={role.llm[lang]} state={code ? "replaced" : "used"} />
              <Option label={block.code[lang]} text={role.code[lang]} state={code ? "used" : "waiting"} />
              <button
                type="button"
                aria-pressed={code}
                aria-label={`${SWAP[lang]}: ${role.name[lang]}`}
                onClick={() =>
                  setSwapped(code ? swapped.filter((name) => name !== role.name.en) : [...swapped, role.name.en])
                }
                className="min-h-11 justify-self-start font-serif text-base text-brand underline decoration-1 underline-offset-4 hover:decoration-2"
              >
                {SWAP[lang]}
              </button>
            </li>
          );
        })}
      </ul>
    </Stage>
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
    <Stage caption={block.caption[lang]}>
      <table className="w-full table-fixed border-collapse text-left text-sm leading-snug">
        <thead>
          <tr>
            {block.head.map((cell) => (
              <th key={cell.en} scope="col" className={cn(LABEL, "pb-2 pr-3 align-bottom font-normal")}>
                {cell[lang]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, r) => {
            const cell = "border-t border-foreground/25 py-5 pr-3 align-baseline";
            return (
              <tr
                key={row.verdict.en}
                style={after(r * 220)}
                className="fx-rise"
              >
                {[row.vulnerable, row.patched].map((outcome, i) => {
                  const { Icon, text } = OUTCOME[outcome];
                  return (
                    <td key={i} className={cell}>
                      <span className="flex flex-col gap-1.5 sm:flex-row sm:gap-2">
                        <Icon
                          aria-hidden
                          className={cn("h-4 w-4 shrink-0 self-start sm:mt-0.5", row.proof ? "text-brand" : "text-muted-foreground")}
                        />
                        {text[lang]}
                      </span>
                    </td>
                  );
                })}
                <td className={cell}>
                  <span className={cn("block font-serif text-xl leading-tight sm:text-2xl", row.proof && "text-brand")}>
                    {row.verdict[lang]}
                  </span>
                  <span className="mt-1.5 block text-muted-foreground">{row.why[lang]}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Stage>
  );
}

const TONE: Record<Tone, string> = {
  strong: "bg-brand",
  soft: "bg-brand/45",
  plain: "bg-foreground/35",
  out: "border border-dashed border-muted-foreground",
};

/**
 * Wholes split into parts. The list under each bar carries every number;
 * pointing at a part, in the bar or the list, dims the others.
 */
export function SharesFigure({ block, lang }: { block: Figure<"shares">; lang: Lang }) {
  const [pointed, setPointed] = useState<string | null>(null);
  return (
    <Stage caption={block.caption[lang]}>
      <div className="space-y-12">
        {block.bars.map((bar, b) => {
          const key = (part: { label: Text }) => `${b}:${part.label.en}`;
          const dim = (part: { label: Text }) =>
            cn("transition-opacity duration-300", pointed?.startsWith(`${b}:`) && pointed !== key(part) && "opacity-30");
          return (
            <div key={bar.title.en} onMouseLeave={() => setPointed(null)}>
              <h3 className="font-serif text-2xl">{bar.title[lang]}</h3>
              <div aria-hidden style={after(150 + b * 350)} className="fx-draw-right mt-5 flex h-12 gap-0.5">
                {bar.parts.map((part) => (
                  <span
                    key={part.label.en}
                    onMouseEnter={() => setPointed(key(part))}
                    className={cn(TONE[part.tone], dim(part))}
                    style={{ flex: `${part.value} 1 0%` }}
                  />
                ))}
              </div>
              <ul className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {bar.parts.map((part, i) => (
                  <li
                    key={part.label.en}
                    style={after(600 + b * 350 + i * 90)}
                    className="fx-rise"
                    onMouseEnter={() => setPointed(key(part))}
                  >
                    <div
                      className={cn(
                        dim(part),
                        "grid grid-cols-[0.75rem_3.25rem_minmax(0,1fr)] gap-x-3 text-sm leading-snug",
                      )}
                    >
                      <span aria-hidden className={cn("mt-3 h-3 w-3", TONE[part.tone])} />
                      <span className={cn("font-serif text-4xl leading-none", part.tone === "strong" && "text-brand")}>
                        {part.value}
                      </span>
                      <span className="pt-2">
                        {part.label[lang]}
                        {part.note && <span className="mt-1 block text-muted-foreground">{part.note[lang]}</span>}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Stage>
  );
}

/** The two defects side by side: what goes in, and what it reaches. */
export function DefectsFigure({ block, lang }: { block: Figure<"defects">; lang: Lang }) {
  const { pollution, traversal } = block;
  return (
    <Stage caption={block.caption[lang]}>
      <div className="grid gap-12 md:grid-cols-2 md:gap-8">
        <div>
          <h3 className="font-serif text-2xl">Prototype pollution</h3>
          <p className={cn(LABEL, "mb-2 mt-4")}>{pollution.input[lang]}</p>
          <code className={cn(BOX, "fx-rise block text-center font-mono")}>__proto__</code>
          <ArrowDown aria-hidden style={after(300)} className={cn(DOWN, "fx-draw-down")} />
          <p style={after(550)} className={cn("fx-rise px-3 py-3 text-center text-sm leading-snug", HOT)}>
            {pollution.target[lang]}
          </p>
          <svg
            aria-hidden
            viewBox="0 0 120 24"
            preserveAspectRatio="none"
            style={after(950)}
            className="fx-draw-down h-12 w-full"
            fill="none"
          >
            {[20, 60, 100].map((x) => (
              <path
                key={x}
                d={`M60 0 C60 14 ${x} 10 ${x} 24`}
                vectorEffect="non-scaling-stroke"
                strokeWidth={2}
                className="stroke-brand"
              />
            ))}
          </svg>
          <div className="grid grid-cols-3 gap-2">
            {["a", "b", "c"].map((name, i) => (
              <code
                key={name}
                style={after(1400 + i * 120)}
                className={cn(BOX, "fx-rise border-brand px-1 text-center font-mono text-brand")}
              >
                {name}
              </code>
            ))}
          </div>
          <p className="mt-3 text-center text-sm text-muted-foreground">{pollution.effect[lang]}</p>
        </div>
        <div>
          <h3 className="font-serif text-2xl">Path traversal</h3>
          <p className={cn(LABEL, "mb-2 mt-4")}>{traversal.input[lang]}</p>
          <code className={cn(BOX, "fx-rise block text-center font-mono")}>../secret.txt</code>
          <ArrowDown aria-hidden style={after(300)} className={cn(DOWN, "fx-draw-down")} />
          <div className="border border-foreground/30 p-3">
            <code style={after(550)} className={cn("fx-rise block px-3 py-3 text-center font-mono text-sm leading-snug", HOT)}>
              secret.txt
            </code>
            <div className="mt-4 border border-dashed border-foreground/40 p-3">
              <p className={LABEL}>{traversal.folder[lang]}</p>
              <code className={cn(BOX, "mt-2 block text-center font-mono text-muted-foreground")}>photo.png</code>
            </div>
          </div>
          <p className="mt-3 text-center text-sm text-muted-foreground">{traversal.effect[lang]}</p>
        </div>
      </div>
    </Stage>
  );
}
