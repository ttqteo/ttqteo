"use client";

import { toViewSource, type ViewSource } from "@/lib/post-views";
import { cn } from "@/lib/utils";
import {
  lastHours,
  RANGES,
  vietnamDay,
  viewStats,
  type RangeDays,
  type ViewReport,
  type ViewStats,
} from "@/lib/view-stats";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState, type ReactNode } from "react";
import { BarList, count, DayChart, DayTable, HourChart } from "./charts";

const SOURCE_LABELS: Record<ViewSource, string> = {
  direct: "Direct or unknown",
  site: "Another page of this site",
  search: "Search engines",
  social: "Social media",
  ai: "AI chats",
  github: "GitHub",
  other: "Other sites",
};

/**
 * /admin/stats. The browser holds the whole report, so a change of the range or
 * the post is local, as on the posts list. `now` comes from the server, so both
 * renders agree on what today is.
 */
export function StatsPage({
  report,
  titles,
  now,
}: {
  report: ViewReport;
  titles: Record<string, string>;
  now: string;
}) {
  const [days, setDays] = useState<RangeDays>(28);
  const [slug, setSlug] = useState<string | null>(null);

  const stats = useMemo(
    () => viewStats(report, { days, slug, today: vietnamDay(new Date(now)) }),
    [report, days, slug, now],
  );
  const hours = useMemo(() => lastHours(report, slug, new Date(now)), [report, slug, now]);

  // A post that was deleted, or got a new slug, has no title to show.
  const titleOf = (key: string) => titles[key] ?? key;
  const options = report.totals
    .filter((row) => row.views > 0)
    .map((row) => row.slug)
    .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));

  return (
    // Same top padding as /admin, which also sits under the toolbar with no navbar.
    <div className="mx-auto max-w-5xl space-y-5 px-2 pb-8 pt-12 sm:px-4">
      <h1 className="font-serif text-2xl">Stats</h1>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="flex border">
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={days === range}
              onClick={() => setDays(range)}
              className={cn(
                "h-9 whitespace-nowrap border-l px-2.5 text-muted-foreground transition-colors first:border-l-0 hover:text-foreground sm:px-3",
                days === range && "bg-muted font-medium text-foreground",
              )}
            >
              {range} days
            </button>
          ))}
        </div>
        <select
          aria-label="Post"
          value={slug ?? ""}
          onChange={(event) => setSlug(event.target.value || null)}
          className="h-9 w-full min-w-0 border bg-background px-2 sm:w-auto sm:max-w-xs sm:flex-1"
        >
          <option value="">All posts</option>
          {options.map((key) => (
            <option key={key} value={key}>
              {titleOf(key)}
            </option>
          ))}
        </select>
        {slug !== null && (
          <Link href={`/blog/${slug}`} target="_blank" className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Open the post
          </Link>
        )}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <Card title="Views">
          <p className="text-5xl font-semibold leading-none">{count(stats.total)}</p>
          <Change stats={stats} days={days} />
          <div className="mt-6">
            {/* A new range is a new chart: the point under the pointer is of the old one. */}
            <DayChart key={days} series={stats.series} />
          </div>
          <DayTable series={stats.series} />
        </Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Card title="Last 48 hours">
            <p className="mb-4 text-3xl font-semibold leading-none">
              {count(hours.reduce((n, h) => n + h.views, 0))}
            </p>
            <HourChart hours={hours} />
          </Card>
          <Card title="Lifetime">
            <p className="text-3xl font-semibold leading-none">{count(stats.lifetime)}</p>
          </Card>
        </div>
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2">
        {slug === null && (
          <Card title="Top posts">
            <BarList
              rows={stats.posts.map((row) => ({ key: row.slug, label: titleOf(row.slug), views: row.views }))}
              onPick={setSlug}
            />
          </Card>
        )}
        <Card title="Where readers came from">
          <BarList
            rows={stats.sources.map((row) => ({
              key: row.source,
              label: SOURCE_LABELS[toViewSource(row.source)],
              views: row.views,
            }))}
          />
        </Card>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0 border p-4">
      <h2 id={id} className="mb-2 text-sm text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Change({ stats, days }: { stats: ViewStats; days: number }) {
  const { change } = stats;
  const percent = change === null ? 0 : Math.round(Math.abs(change) * 100);
  let text: ReactNode;
  if (change === null) text = `No views in the ${days} days before`;
  else if (percent === 0) text = `About the same as the ${days} days before`;
  else {
    const up = change > 0;
    const Icon = up ? ArrowUpIcon : ArrowDownIcon;
    text = (
      <>
        <Icon
          aria-hidden
          className={cn("h-4 w-4", up ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}
        />
        {count(percent)}% {up ? "more" : "less"} than the {days} days before
      </>
    );
  }
  return <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">{text}</p>;
}
