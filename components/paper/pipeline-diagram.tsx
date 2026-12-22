"use client";

import { useEffect, useId, useState } from "react";
import type { Block, Lang, PipelineStepId, Text } from "@/data/papers/types";
import { cn } from "@/lib/utils";
import { StepDrawing } from "./drawings";
import { CAPTION, FIGURE, useSeen } from "./stage";

type Steps = Extract<Block, { kind: "pipeline" }>["steps"];

const MAIN_LINE: PipelineStepId[] = ["input", "plan", "implement", "execute", "oracle", "confirmed"];

/** The example: the first input fails, the second one passes. */
const RUN: PipelineStepId[] = [
  ...MAIN_LINE.slice(0, 5),
  "reflect",
  ...MAIN_LINE.slice(2),
];
const LAST = RUN.length - 1;
const REFLECT = RUN.indexOf("reflect");
const STEP_MS = 2000;

/**
 * A made-up package, small enough to read. The code behaves as shown: in an
 * object literal `__proto__` sets the prototype and makes no key, so only the
 * parsed input reaches `Object.prototype`.
 */
const PATCH = [
  "  function merge(target, source) {",
  "    for (const key in source) {",
  '+     if (key === "__proto__") continue;',
  "      if (isObject(source[key]))",
  "        merge(target[key] ??= {}, source[key]);",
  "      else target[key] = source[key];",
  "    }",
  "  }",
];

const TRIES = [
  { input: "{ __proto__: { x: 1 } }", vulnerable: "undefined", patched: "undefined", passes: false },
  { input: `JSON.parse('{"__proto__": {"x": 1}}')`, vulnerable: "1", patched: "undefined", passes: true },
];

const UI = {
  diagram: { en: "Pipeline steps", vi: "Các bước của pipeline" },
  patch: { en: "The fix commit", vi: "Fix commit" },
  plan: {
    en: "The fix blocks the key __proto__. So that is the key to try.",
    vi: "Bản sửa chặn key __proto__. Vậy đó chính là key nên thử.",
  },
  reflect: {
    en: "Written this way, __proto__ sets the prototype and makes no key. Build the object with JSON.parse.",
    vi: "Viết như vậy, __proto__ chỉ gán prototype chứ không tạo ra key. Hãy tạo object bằng JSON.parse.",
  },
  attempt: { en: "Attempt", vi: "Lần thử" },
  input: { en: "Input", vi: "Input" },
  vulnerable: { en: "({}).x, vulnerable", vi: "({}).x, bản có lỗ hổng" },
  patched: { en: "({}).x, patched", vi: "({}).x, bản đã vá" },
  oracle: { en: "Oracle", vi: "Oracle" },
  fails: { en: "Fails", vi: "Trượt" },
  passes: { en: "Passes", vi: "Đạt" },
  why: {
    en: "x now exists on an empty object, on the vulnerable version only.",
    vi: "x xuất hiện trên một object rỗng, và chỉ ở bản có lỗ hổng.",
  },
  caption: {
    en: "A made-up example of one run, not a result from the paper.",
    vi: "Ví dụ tự đặt cho một lần chạy, không phải kết quả của bài báo.",
  },
  replay: { en: "Play again", vi: "Chạy lại" },
  stop: { en: "Stop", vi: "Dừng" },
} satisfies Record<string, Text>;

const LABEL = "font-mono text-xs text-muted-foreground";
const NOTE = "font-serif text-lg italic leading-snug text-brand";
const CELL = "border-t border-border py-3 md:border-0 md:py-0";
const FADE = "transition-opacity duration-500 motion-reduce:transition-none";

/** Out of sight but still holding its place, so nothing moves as the run goes on. */
const shown = (on: boolean) => cn(FADE, on ? "opacity-100" : "invisible opacity-0");

/**
 * The loop of the paper, worked through on one example. The line of steps is a
 * row of real buttons; the sheet under it fills in as the run gets there, and
 * a step that is pressed takes the sheet to that point.
 */
export function PipelineDiagram({ steps, lang }: { steps: Steps; lang: Lang }) {
  const [at, setAt] = useState(LAST);
  const [playing, setPlaying] = useState(false);
  const panelId = useId();
  const current = RUN[at];

  const play = () => {
    setAt(0);
    setPlaying(true);
  };
  const ref = useSeen<HTMLElement>(() => setAt(0), play);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => (at < LAST ? setAt(at + 1) : setPlaying(false)), STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, at]);

  const step = (id: PipelineStepId) => (
    <button
      type="button"
      aria-pressed={current === id}
      aria-controls={panelId}
      onClick={() => {
        setPlaying(false);
        setAt(RUN.lastIndexOf(id));
      }}
      className={cn(
        "flex flex-col items-center font-serif text-base leading-tight transition-colors hover:text-brand md:text-lg",
        current === id ? "text-brand underline decoration-2 underline-offset-[6px]" : "text-foreground",
      )}
    >
      <StepDrawing id={id} inked={at >= RUN.indexOf(id)} />
      <span className="min-h-11 bg-background pt-2.5 md:px-2.5">{steps[id].label[lang]}</span>
    </button>
  );

  // The ink reaches the middle of the current step; REFLECT hangs off the oracle.
  const reached = current === "reflect" ? 4 : MAIN_LINE.indexOf(current);

  return (
    <figure ref={ref} className={FIGURE}>
      <div role="group" aria-label={UI.diagram[lang]} className="relative md:pb-36">
        <span aria-hidden className="absolute left-[8.333%] right-[8.333%] top-[5.875rem] hidden h-px bg-border md:block">
          <span
            className="block h-px origin-left bg-foreground transition-transform duration-700 ease-in-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${reached / 5})` }}
          />
        </span>
        <div className="relative grid grid-cols-3 gap-y-4 md:grid-cols-6">
          {MAIN_LINE.map((id, i) => (
            <div key={id} className="relative flex items-start justify-center">
              {i % 3 > 0 && (
                <span aria-hidden className="absolute left-0 top-6 -translate-x-1/2 text-muted-foreground md:hidden">
                  →
                </span>
              )}
              {step(id)}
            </div>
          ))}
        </div>

        {/* The way back: half an ellipse from the oracle to IMPLEMENT, the
            middles of the fifth and the third of six columns. */}
        <span
          aria-hidden
          className={cn(
            "absolute left-[41.667%] right-[25%] top-[7.25rem] hidden h-[7.5rem] border-x border-b transition-colors duration-500 [border-radius:0_0_50%_50%/0_0_100%_100%] md:block",
            current === "reflect" ? "border-brand" : "border-foreground/30",
          )}
        >
          <svg
            viewBox="0 0 10 7"
            className={cn("absolute -left-[5.5px] -top-1 h-[7px] w-[10px]", current === "reflect" ? "fill-brand" : "fill-foreground")}
          >
            <path d="M5 0 10 7H0Z" />
          </svg>
        </span>
        <div className="mt-4 flex items-center justify-center gap-3 md:absolute md:left-[58.333%] md:top-[8.875rem] md:mt-0 md:-translate-x-1/2">
          <span aria-hidden className="text-muted-foreground md:hidden">
            ↺
          </span>
          {step("reflect")}
        </div>
      </div>

      <div id={panelId} aria-live={playing ? "off" : "polite"} className="mt-6 min-h-[8.5rem] sm:min-h-24 md:mt-4 md:min-h-[5.25rem]">
        <p className="max-w-[62ch] leading-relaxed text-ink-soft">{steps[current].text[lang]}</p>
      </div>

      <div className="mt-6 grid gap-x-10 gap-y-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className={LABEL}>{UI.patch[lang]}</p>
          <pre className="mt-3 overflow-x-auto font-mono text-[13px] leading-[1.75]">
            {PATCH.map((line) => (
              <span key={line} className={cn("block w-max", line.startsWith("+") ? "text-foreground" : "text-muted-foreground")}>
                {line.startsWith("+") ? (
                  <>
                    {line.slice(0, 6)}
                    <span className="relative">
                      {line.slice(6)}
                      <span
                        aria-hidden
                        className="absolute inset-x-0 -bottom-0.5 h-0.5 origin-left bg-brand transition-transform duration-700 motion-reduce:transition-none"
                        style={{ transform: `scaleX(${at >= 1 ? 1 : 0})` }}
                      />
                    </span>
                  </>
                ) : (
                  line
                )}
              </span>
            ))}
          </pre>
        </div>
        <p className={cn(NOTE, "md:pt-[4.6rem]", shown(at >= 1))}>{UI.plan[lang]}</p>
      </div>

      <table className="mt-9 block w-full text-left md:table md:table-fixed">
        <thead className="sr-only md:not-sr-only md:table-header-group">
          <tr className={cn(LABEL, "align-bottom")}>
            <th scope="col" className="w-[42%] pb-2 font-normal">{UI.input[lang]}</th>
            <th scope="col" className="w-[20%] pb-2 pr-4 font-normal">{UI.vulnerable[lang]}</th>
            <th scope="col" className="w-[20%] pb-2 pr-4 font-normal">{UI.patched[lang]}</th>
            <th scope="col" className="pb-2 font-normal">{UI.oracle[lang]}</th>
          </tr>
        </thead>
        {TRIES.map((attempt, n) => {
          // The steps of this attempt: the input, the two runs, the verdict.
          const written = n === 0 ? 2 : REFLECT + 1;
          const struck = n === 0 && at >= REFLECT;
          const cell = "block md:table-cell md:border-t md:border-foreground/25 md:py-4 md:pr-4 md:align-baseline";
          const value = (result: string, label: Text) => (
            <td className={cn(cell, "py-1")}>
              <span className={cn("flex items-baseline justify-between gap-4 md:block", shown(at >= written + 1))}>
                <span className={cn(LABEL, "md:hidden")}>{label[lang]}</span>
                <code className={cn("font-mono text-sm", result === "undefined" ? "text-muted-foreground" : "font-semibold text-brand")}>
                  {result}
                </code>
              </span>
            </td>
          );
          return (
            <tbody key={attempt.input} className="block md:table-row-group">
              <tr className={cn("block md:table-row", n === 0 ? CELL : "md:border-0")}>
                <td className={cn(cell, "py-1")}>
                  <span className={cn("block", shown(at >= written))}>
                    <span className={cn(LABEL, "mb-1 block")}>
                      {UI.attempt[lang]} {n + 1}
                    </span>
                    <code
                      className={cn(
                        "relative inline-block max-w-full break-words font-mono text-sm transition-colors duration-500",
                        struck && "text-muted-foreground line-through decoration-brand decoration-2",
                      )}
                    >
                      {attempt.input}
                    </code>
                  </span>
                </td>
                {value(attempt.vulnerable, UI.vulnerable)}
                {value(attempt.patched, UI.patched)}
                <td className={cn(cell, "py-1 md:!pr-0")}>
                  <span className={cn("flex items-baseline justify-between gap-4 md:block", shown(at >= written + 2))}>
                    <span className={cn(LABEL, "md:hidden")}>{UI.oracle[lang]}</span>
                    <span className={cn("font-serif text-3xl leading-none", attempt.passes ? "text-brand" : "text-muted-foreground")}>
                      {(attempt.passes ? UI.passes : UI.fails)[lang]}
                    </span>
                  </span>
                </td>
              </tr>
              <tr className="block md:table-row">
                <td colSpan={4} className="block pb-5 pt-1 md:table-cell">
                  <p className={cn(NOTE, "max-w-[58ch]", shown(at >= (n === 0 ? REFLECT : LAST)))}>
                    {(n === 0 ? UI.reflect : UI.why)[lang]}
                  </p>
                </td>
              </tr>
            </tbody>
          );
        })}
      </table>

      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6">
        <span className={cn(CAPTION, "mt-4")}>{UI.caption[lang]}</span>
        <button
          type="button"
          onClick={() => (playing ? setPlaying(false) : play())}
          className="min-h-11 font-serif text-base text-brand underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          {(playing ? UI.stop : UI.replay)[lang]}
        </button>
      </figcaption>
    </figure>
  );
}
