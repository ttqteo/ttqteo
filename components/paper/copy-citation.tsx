"use client";

import { useState } from "react";
import type { Lang, Text } from "@/data/papers/types";

type CopyState = "idle" | "copied" | "failed";

const LABEL: Record<CopyState, Text> = {
  idle: { en: "Copy BibTeX", vi: "Sao chép BibTeX" },
  copied: { en: "Copied", vi: "Đã sao chép" },
  failed: {
    en: "Could not copy, select the text instead",
    vi: "Không sao chép được, hãy bôi đen văn bản",
  },
};

export function CopyCitation({ bibtex, lang }: { bibtex: string; lang: Lang }) {
  const [state, setState] = useState<CopyState>("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(bibtex);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="border border-border bg-panel">
      <div className="flex flex-wrap items-center gap-x-4 border-b border-border px-4">
        <button
          type="button"
          onClick={copy}
          className="min-h-11 font-mono text-[13px] text-brand underline-offset-4 hover:underline"
        >
          {LABEL.idle[lang]}
        </button>
        <span role="status" className="font-mono text-xs text-muted-foreground">
          {state !== "idle" && LABEL[state][lang]}
        </span>
      </div>
      <div className="px-4">
        <pre lang="en" className="whitespace-pre-wrap text-[13px] leading-relaxed [overflow-wrap:anywhere]">
          <code>{bibtex}</code>
        </pre>
      </div>
    </div>
  );
}
