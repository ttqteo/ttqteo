import { PageFrame } from "@/components/page-frame";

/**
 * Stands in for a `ReaderArticle` while the server renders it.
 *
 * Shared by every route that renders one, so the shape a reader sees on the way
 * in cannot drift from the shape that arrives. It mirrors the real layout
 * (page frame, back link, large title, description, one meta row, body, contents
 * rail) rather than showing a spinner, because the point is that the page does
 * not appear to jump when the content lands. There is no author line: the page
 * has none.
 *
 * Lives in a component rather than in each `loading.tsx` because Next requires
 * a default export per segment, and three copies of this would be three things
 * to keep in step.
 *
 * `data-reader-skeleton` is the hook a test finds it by. Both post routes are
 * pre-rendered, so Next waits for the whole page before it answers a first
 * visit and a browser rarely sees this; a unit render covers it.
 */
export function ReaderArticleSkeleton() {
  return (
    <PageFrame>
      <div data-reader-skeleton className="relative flex min-h-[70vh] gap-10">
        <article className="mx-auto min-w-0 max-w-[920px] flex-1 animate-pulse lg:mx-0">
          <div className="flex min-h-11 items-center">
            <div className="h-4 w-24 rounded bg-muted" />
          </div>
          <div className="mt-5 h-10 w-3/4 rounded bg-muted sm:mt-6 sm:h-14" />
          <div className="mt-4 h-5 w-2/3 rounded bg-muted sm:mt-5" />
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
            <div className="h-3 w-24 rounded bg-muted" />
            <div className="h-3 w-20 rounded bg-muted" />
            <div className="h-3 w-12 rounded bg-muted" />
          </div>
          <div className="mt-8 space-y-3 border-t border-border pt-8 sm:mt-10 sm:pt-9">
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-[95%] rounded bg-muted" />
            <div className="h-4 w-[90%] rounded bg-muted" />
            <div className="h-4 w-[60%] rounded bg-muted" />
            <div className="mb-2 mt-8 h-7 w-2/5 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-[88%] rounded bg-muted" />
            <div className="h-4 w-[92%] rounded bg-muted" />
            <div className="h-4 w-[70%] rounded bg-muted" />
            <div className="mb-2 mt-8 h-7 w-1/3 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-[85%] rounded bg-muted" />
            <div className="h-4 w-[75%] rounded bg-muted" />
          </div>
        </article>

        <aside className="hidden w-[220px] shrink-0 animate-pulse flex-col py-3 lg:flex">
          <div className="h-11 shrink-0" aria-hidden />
          <div className="mb-4 h-3 w-16 rounded bg-muted" />
          <div className="space-y-2.5">
            <div className="h-3 w-5/6 rounded bg-muted" />
            <div className="h-3 w-3/4 rounded bg-muted" />
            <div className="h-3 w-4/5 rounded bg-muted" />
            <div className="h-3 w-2/3 rounded bg-muted" />
          </div>
        </aside>
      </div>
    </PageFrame>
  );
}
