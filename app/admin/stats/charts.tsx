"use client";

import { bareDateParts, displayDate } from "@/lib/display-date";
import { cn } from "@/lib/utils";
import { axisTicks, vietnamDay, vietnamTime } from "@/lib/view-stats";
import { HeartIcon } from "lucide-react";
import { useState, type KeyboardEvent, type PointerEvent } from "react";

export const count = (n: number) => n.toLocaleString("en-US");
const views = (n: number) => `${count(n)} ${n === 1 ? "view" : "views"}`;
/** The same for a screen reader only, where the page shows a bare number. */
const unit = (n: number, one: string) => <span className="sr-only">{n === 1 ? ` ${one}` : ` ${one}s`}</span>;

/** The brand orange is too light for a mark on the dark page, so that has a darker step. */
const MARK = "text-brand dark:text-[#d9703f]";

/**
 * Which of `length` points the reader is on: the one nearest the pointer, or
 * the one the arrow keys moved to. `slots` is for bars, which fill the width
 * side by side, where the points of a line run from edge to edge.
 */
function usePoint(length: number, slots: boolean) {
  const [index, setIndex] = useState<number | null>(null);
  const move = (to: number) => setIndex(Math.min(length - 1, Math.max(0, to)));
  return {
    index,
    handlers: {
      onPointerMove(event: PointerEvent<HTMLElement>) {
        const box = event.currentTarget.getBoundingClientRect();
        if (box.width === 0) return;
        const at = (event.clientX - box.left) / box.width;
        move(slots ? Math.floor(at * length) : Math.round(at * (length - 1)));
      },
      onPointerLeave: () => setIndex(null),
      onFocus: () => move(length - 1),
      onBlur: () => setIndex(null),
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        move((index ?? length - 1) + step);
      },
    },
  };
}

/** "29 Dec", or "Dec 2026" on a chart too long for days to matter. */
function axisDay(day: string, long: boolean): string {
  const [date, month, year] = displayDate(day).split(" ");
  return long ? `${month} ${year}` : `${date} ${month}`;
}

/** Views per day as a line over a light wash, with a readout that follows the pointer. */
export function DayChart({ series }: { series: { day: string; views: number }[] }) {
  const last = series.length - 1;
  const { index, handlers } = usePoint(series.length, false);
  const point = index === null ? null : series[index];

  const ticks = axisTicks(Math.max(...series.map((p) => p.views)));
  const top = ticks[ticks.length - 1];
  const x = (i: number) => (i / last) * 100;
  const y = (n: number) => 100 - (n / top) * 100;
  const line = series.map((p, i) => `${i === 0 ? "M" : "L"}${x(i)} ${y(p.views)}`).join("");
  const labels = [0, 1, 2, 3].map((i) => Math.round((i * last) / 3));

  return (
    <div className="pr-9 font-mono text-[11px] text-muted-foreground">
      <div
        role="group"
        aria-label="Views per day"
        tabIndex={0}
        className="relative h-52 touch-pan-y outline-none focus-visible:ring-1 focus-visible:ring-ring"
        {...handlers}
      >
        {ticks.map((tick) => (
          <div
            key={tick}
            aria-hidden
            className="absolute inset-x-0 border-t border-border"
            style={{ top: `${y(tick)}%` }}
          >
            <span className="absolute left-full -translate-y-1/2 pl-2 tabular-nums">{count(tick)}</span>
          </div>
        ))}
        {/* Stretched to the box, so the line has a width that does not stretch with it. */}
        <svg
          aria-hidden
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={cn("absolute inset-0 h-full w-full overflow-visible", MARK)}
        >
          <path d={`${line}L100 100L0 100Z`} fill="currentColor" fillOpacity={0.1} />
          <path
            d={line}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {point && index !== null && (
          <>
            <div aria-hidden className="absolute inset-y-0 w-px bg-foreground/30" style={{ left: `${x(index)}%` }} />
            <div
              aria-hidden
              className={cn("absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-2 ring-background", MARK)}
              style={{ left: `${x(index)}%`, top: `${y(point.views)}%` }}
            />
          </>
        )}
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute top-0 whitespace-nowrap",
            point && "border bg-background px-2.5 py-1.5 shadow-sm",
          )}
          style={
            index === null
              ? undefined
              : { left: `${x(index)}%`, transform: `translateX(${x(index) < 50 ? "10px" : "calc(-100% - 10px)"})` }
          }
        >
          {point && (
            <>
              <div className="font-sans text-sm font-semibold text-foreground">{views(point.views)}</div>
              <div>{displayDate(point.day)}</div>
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="relative mt-2 h-4">
        {labels.map((i) => (
          <span
            key={i}
            className={cn("absolute whitespace-nowrap", i === last ? "-translate-x-full" : i > 0 && "-translate-x-1/2")}
            style={{ left: `${x(i)}%` }}
          >
            {axisDay(series[i].day, series.length > 90)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The same numbers as text, the newest day first. */
export function DayTable({ series }: { series: { day: string; views: number }[] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Show as a table</summary>
      <div className="mt-2 max-h-64 overflow-y-auto border-t">
        <table className="w-full">
          <thead className="sr-only">
            <tr>
              <th>Day</th>
              <th>Views</th>
            </tr>
          </thead>
          <tbody>
            {series.toReversed().map((p) => (
              <tr key={p.day} className="border-b last:border-0">
                <td className="py-1.5 text-muted-foreground">{displayDate(p.day)}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{count(p.views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** One bar per hour. The line under it reads out the hour the reader is on. */
export function HourChart({ hours }: { hours: { hour: string; views: number }[] }) {
  const { index, handlers } = usePoint(hours.length, true);
  const point = index === null ? null : hours[index];
  const top = Math.max(1, ...hours.map((h) => h.views));
  const at = point && new Date(point.hour);
  const day = at && bareDateParts(vietnamDay(at)) ? axisDay(vietnamDay(at), false) : "";

  return (
    <div className="font-mono text-[11px] text-muted-foreground">
      <div
        role="group"
        aria-label="Views per hour"
        tabIndex={0}
        className="flex h-20 touch-pan-y items-end border-b outline-none focus-visible:ring-1 focus-visible:ring-ring"
        {...handlers}
      >
        {hours.map((h, i) => (
          <div key={h.hour} aria-hidden className={cn("flex h-full flex-1 items-end px-px", index === i && "bg-muted")}>
            <div className={cn("w-full rounded-t-[2px] bg-current", MARK)} style={{ height: `${(h.views / top) * 100}%` }} />
          </div>
        ))}
      </div>
      <div role="status" className="mt-2 flex h-4 justify-between whitespace-nowrap">
        {point && at ? (
          <span>
            <span className="font-sans font-semibold text-foreground">{views(point.views)}</span> {vietnamTime(at)}, {day}
          </span>
        ) : (
          <>
            <span>48 hours ago</span>
            <span>now</span>
          </>
        )}
      </div>
    </div>
  );
}

/** Names with their views, and likes if given, each over a bar as long as its share of the most views. */
export function BarList({
  rows,
  onPick,
}: {
  rows: { key: string; label: string; views: number; likes?: number }[];
  /** Makes each row a button. */
  onPick?: (key: string) => void;
}) {
  if (rows.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">No views in this period yet.</p>;
  }
  const top = Math.max(1, rows[0].views);
  return (
    <ul>
      {rows.map((row) => {
        const content = (
          <>
            <span className="flex items-baseline justify-between gap-4 text-sm">
              <span className="truncate" title={row.label}>
                {row.label}
              </span>
              {row.likes === undefined ? (
                <span className="tabular-nums">{count(row.views)}</span>
              ) : (
                <span className="flex shrink-0 tabular-nums">
                  <span className="flex min-w-10 items-center justify-end gap-1 text-muted-foreground">
                    <HeartIcon aria-hidden className="h-3 w-3" />
                    {count(row.likes)}
                    {unit(row.likes, "like")}
                  </span>
                  <span className="min-w-12 text-right">
                    {count(row.views)}
                    {unit(row.views, "view")}
                  </span>
                </span>
              )}
            </span>
            <span
              aria-hidden
              className={cn("mt-1.5 block h-1 rounded-r-[2px] bg-current", MARK)}
              style={{ width: `${(row.views / top) * 100}%` }}
            />
          </>
        );
        return (
          <li key={row.key}>
            {onPick ? (
              <button
                type="button"
                onClick={() => onPick(row.key)}
                className="block w-full py-2 text-left transition-colors hover:bg-muted/50"
              >
                {content}
              </button>
            ) : (
              <div className="py-2">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
