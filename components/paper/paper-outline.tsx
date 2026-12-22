"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Chapter, Lang, Text } from "@/data/papers/types";
import { cn } from "@/lib/utils";

const CONTENTS: Text = { en: "On this page", vi: "Trong trang này" };

/** The page's h1. The outline repeats its text once it has scrolled away. */
export const TITLE_ID = "paper-title";

/** A chapter is current once its top passes this line, in px from the window's top. */
const READING_LINE = 160;

/** The chapter being read. `pin` marks one at once, for a click in the outline. */
function useCurrentChapter(chapters: Chapter[]) {
  const [current, setCurrent] = useState<string | undefined>(chapters[0]?.id);
  // The last chapters are too short to reach the reading line, so a clicked one
  // stays marked until the reader scrolls on their own.
  const pinned = useRef(false);

  useEffect(() => {
    const update = () => {
      if (pinned.current) return;
      const root = document.documentElement;
      const atEnd = root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2;
      const passed = chapters.filter(
        ({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= READING_LINE,
      );
      setCurrent((atEnd ? chapters.at(-1) : (passed.at(-1) ?? chapters[0]))?.id);
    };
    const unpin = () => {
      pinned.current = false;
    };
    const ownScroll = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    window.addEventListener("scroll", update, { passive: true });
    for (const type of ownScroll) window.addEventListener(type, unpin, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      for (const type of ownScroll) window.removeEventListener(type, unpin);
    };
  }, [chapters]);

  const pin = (id: string) => {
    pinned.current = true;
    setCurrent(id);
  };
  return [current, pin] as const;
}

/** True once the h1 is above the window, under the site bar. */
function useTitleGone() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const title = document.getElementById(TITLE_ID);
    if (!title) return;
    const observer = new IntersectionObserver(
      ([entry]) => setGone(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: "-56px 0px 0px 0px" },
    );
    observer.observe(title);
    return () => observer.disconnect();
  }, []);
  return gone;
}

/**
 * The chapters of the page: a sticky list on the left from `lg` up, and under
 * that a sticky button that opens the same list. Both name the paper once its
 * title has scrolled away.
 */
export function PaperOutline({ title, chapters, lang }: { title?: string; chapters: Chapter[]; lang: Lang }) {
  const [current, pin] = useCurrentChapter(chapters);
  const titleGone = useTitleGone() && !!title;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const index = chapters.findIndex((c) => c.id === current);

  return (
    <nav
      aria-label={CONTENTS[lang]}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      className="sticky top-14 z-20 -mx-5 self-start border-b border-border bg-background px-5 sm:-mx-10 sm:px-10 lg:top-20 lg:mx-0 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:border-0 lg:p-0 [.is-admin_&]:top-[92px]"
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="paper-outline"
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center gap-3 text-left text-sm lg:hidden"
      >
        <span className={cn("shrink-0 font-mono text-xs text-muted-foreground", titleGone && "sr-only")}>
          {CONTENTS[lang]}
        </span>
        <span className="min-w-0 flex-1">
          {titleGone && (
            <span lang="en" className="block truncate text-xs leading-4 text-muted-foreground">
              {title}
            </span>
          )}
          <span className="block truncate leading-5">
            {index + 1}. {chapters[index]?.title[lang]}
          </span>
        </span>
        <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      <div
        id="paper-outline"
        className={cn(
          "absolute inset-x-0 top-full max-h-[70vh] overflow-y-auto border-b border-border bg-background px-5 pb-3 sm:px-10 lg:static lg:block lg:max-h-none lg:overflow-visible lg:border-0 lg:p-0",
          !open && "hidden",
        )}
      >
        <div
          className={cn(
            "hidden transition-[grid-template-rows,opacity] duration-200 motion-reduce:transition-none lg:grid",
            titleGone ? "grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0",
          )}
        >
          <a
            href={`#${TITLE_ID}`}
            lang="en"
            className="min-h-0 overflow-hidden font-serif text-base leading-snug transition-colors hover:text-brand"
          >
            <span className="block pb-5">{title}</span>
          </a>
        </div>
        <p className="mb-3 hidden font-mono text-xs text-muted-foreground lg:block">{CONTENTS[lang]}</p>
        <ol>
          {chapters.map((chapter, i) => (
            <li key={chapter.id}>
              <a
                href={`#${chapter.id}`}
                aria-current={chapter.id === current ? "location" : undefined}
                onClick={() => {
                  pin(chapter.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex min-h-11 items-center gap-3 border-l-2 py-1.5 pl-3 text-sm leading-snug transition-colors hover:text-brand lg:min-h-9",
                  chapter.id === current ? "border-brand text-brand" : "border-border text-muted-foreground",
                )}
              >
                <span className="font-mono text-xs tabular-nums">{i + 1}</span>
                {chapter.title[lang]}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
