"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import type { Block, Lang, PipelineStepId, Text } from "@/data/papers/types";
import { cn } from "@/lib/utils";

type Steps = Extract<Block, { kind: "pipeline" }>["steps"];

const MAIN_LINE: PipelineStepId[] = [
  "input",
  "plan",
  "implement",
  "execute",
  "oracle",
  "confirmed",
];

const UI = {
  diagram: { en: "Pipeline steps", vi: "Các bước của pipeline" },
  pass: { en: "pass", vi: "đạt" },
  fail: { en: "fail", vi: "trượt" },
  retry: { en: "retry", vi: "thử lại" },
  failLong: { en: "if the oracle rejects it", vi: "nếu oracle từ chối" },
  retryLong: { en: "retry from IMPLEMENT", vi: "thử lại từ IMPLEMENT" },
} satisfies Record<string, Text>;

const ICON = "h-3.5 w-3.5 shrink-0";
const EDGE_LABEL = "font-mono text-[11px] leading-none text-muted-foreground";

/**
 * The loop of the paper as real buttons, so every step takes a click, Enter or
 * Space. From `md` up it is one row with the way back drawn under it; on a phone
 * the same steps run down the page.
 */
export function PipelineDiagram({ steps, lang }: { steps: Steps; lang: Lang }) {
  const [selected, setSelected] = useState<PipelineStepId>("input");
  const panelId = useId();

  const step = (id: PipelineStepId, className?: string) => (
    <button
      type="button"
      aria-pressed={selected === id}
      aria-controls={panelId}
      onClick={() => setSelected(id)}
      className={cn(
        "min-h-14 w-full border bg-background px-1.5 py-2 font-mono text-xs leading-snug transition-colors hover:border-brand",
        selected === id ? "border-brand text-brand ring-1 ring-brand" : "border-muted-foreground/50",
        className,
      )}
    >
      {steps[id].label[lang]}
    </button>
  );

  return (
    <div className="border border-border bg-panel p-4 sm:p-5">
      <div
        role="group"
        aria-label={UI.diagram[lang]}
        className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1fr)_1.75rem_minmax(0,1fr)_1.75rem_minmax(0,1fr)_1.75rem_minmax(0,1fr)_1.75rem_minmax(0,1fr)]"
      >
        {MAIN_LINE.map((id, i) => (
          <div key={id} className="contents">
            {i > 0 && (
              <span
                aria-hidden
                className="relative flex h-8 items-center justify-center gap-2 text-muted-foreground md:h-auto"
              >
                <ArrowDown className={cn(ICON, "md:hidden")} />
                <ArrowRight className={cn(ICON, "hidden md:block")} />
                {id === "confirmed" && (
                  <span className={cn(EDGE_LABEL, "md:absolute md:bottom-1")}>{UI.pass[lang]}</span>
                )}
              </span>
            )}
            {step(id)}
          </div>
        ))}

        {/* Phone: the way back as a last step with its two conditions in words. */}
        <span
          aria-hidden
          className={cn(EDGE_LABEL, "mt-6 border-t border-dashed border-muted-foreground/50 pt-4 text-center md:hidden")}
        >
          {UI.failLong[lang]}
        </span>

        {/* Wide: oracle, down and left to REFLECT, then left and up to IMPLEMENT. */}
        <span aria-hidden className="relative hidden md:col-start-5 md:row-start-2 md:block">
          <span className="absolute left-1/2 right-0 top-1 h-[calc(50%-0.25rem)] border-b border-l border-muted-foreground/60" />
          <ArrowUp className={cn(ICON, "absolute left-1/2 top-0 -translate-x-1/2 text-muted-foreground")} />
          <span className={cn(EDGE_LABEL, "absolute right-0 top-[calc(50%+0.375rem)]")}>{UI.retry[lang]}</span>
        </span>
        <span aria-hidden className="relative hidden md:col-start-6 md:row-start-2 md:block">
          <span className="absolute inset-x-0 top-0 h-1/2 border-b border-muted-foreground/60" />
        </span>
        <div className="py-3 md:col-start-7 md:row-start-2 md:py-6">{step("reflect")}</div>
        <span aria-hidden className="relative hidden md:col-start-8 md:row-start-2 md:block">
          <span className="absolute inset-x-1 top-0 h-1/2 border-b border-muted-foreground/60 md:right-0" />
          <ArrowLeft className={cn(ICON, "absolute left-0 top-1/2 -translate-y-1/2 text-muted-foreground")} />
        </span>
        <span aria-hidden className="relative hidden md:col-start-9 md:row-start-2 md:block">
          <span className="absolute left-0 right-1/2 top-0 h-1/2 border-b border-r border-muted-foreground/60" />
          <span className={cn(EDGE_LABEL, "absolute left-0 top-[calc(50%+0.375rem)]")}>{UI.fail[lang]}</span>
        </span>

        <span aria-hidden className={cn(EDGE_LABEL, "flex items-center justify-center gap-2 md:hidden")}>
          <ArrowUp className={ICON} />
          {UI.retryLong[lang]}
        </span>
      </div>

      <div id={panelId} aria-live="polite" className="mt-5 min-h-28 border-t border-border pt-4">
        <p className="font-mono text-xs text-brand">{steps[selected].label[lang]}</p>
        <p className="mt-2 max-w-[65ch] leading-relaxed text-ink-soft">{steps[selected].text[lang]}</p>
      </div>
    </div>
  );
}
