import { PageFrame } from "@/components/page-frame";

const BAR = "block animate-pulse bg-muted";

/** A Written row: the 180px date column, a title, the arrow's room. */
function SkeletonRow() {
  return (
    <li
      data-skeleton="row"
      className="grid grid-cols-1 items-baseline gap-x-12 gap-y-2 border-t border-border py-5 sm:grid-cols-[180px_minmax(0,1fr)_24px]"
    >
      <span className={`${BAR} h-3 w-20`} />
      <span className={`${BAR} h-6 w-2/3`} />
    </li>
  );
}

function SkeletonYear({ rows }: { rows: number }) {
  return (
    <section>
      <span className={`${BAR} mb-5 h-9 w-24`} />
      <ul>
        {Array.from({ length: rows }).map((_, i) => (
          <SkeletonRow key={i} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The shape of /blog while it loads: the title and its count, the filter, the
 * featured post, then two years of rows. /blog is static and prefetched whole,
 * so a browser rarely shows this; it is here for the render that does.
 */
export default function Loading() {
  return (
    <PageFrame>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 sm:mb-12">
        <span data-skeleton="title" className={`${BAR} h-12 w-48 sm:h-16`} />
        <span className={`${BAR} h-3 w-16`} />
      </div>

      <div className="mb-4 flex min-h-11 items-center gap-5">
        <span className={`${BAR} h-3 w-12`} />
        <span className={`${BAR} h-3 w-14`} />
        <span className={`${BAR} h-3 w-14`} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-x-12 gap-y-4 border-y border-border py-10 sm:grid-cols-[180px_minmax(0,1fr)] sm:pb-12">
        <span className="flex flex-col gap-2">
          <span className={`${BAR} h-3 w-10`} />
          <span className={`${BAR} h-3 w-20`} />
          <span className={`${BAR} h-3 w-16`} />
        </span>
        <span className="flex flex-col gap-5">
          <span className={`${BAR} h-9 w-5/6 sm:h-12`} />
          <span className={`${BAR} h-4 w-2/3`} />
          <span className={`${BAR} h-3 w-14`} />
        </span>
      </div>

      <div className="mt-6 flex flex-col gap-14">
        <SkeletonYear rows={4} />
        <SkeletonYear rows={3} />
      </div>
    </PageFrame>
  );
}
