// Without its own, /admin/stats would inherit the posts list skeleton.
export default function AdminStatsLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-2 pb-8 pt-12 sm:px-4">
      <div className="h-7 w-20 animate-pulse rounded bg-muted" />
      <div className="h-9 w-full max-w-md animate-pulse rounded bg-muted/60" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="h-[380px] animate-pulse border bg-muted/40" />
        <div className="h-[380px] animate-pulse border bg-muted/40" />
      </div>
    </div>
  );
}
