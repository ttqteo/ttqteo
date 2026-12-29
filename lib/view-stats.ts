import { addDaysToKey, type DateKey } from "@/lib/date-key";

/** What post_view_report() in supabase/add_post_views.sql returns. Its days are Vietnam days. */
export type ViewReport = {
  days: { day: DateKey; slug: string; source: string; views: number }[];
  hours: { hour: string; slug: string; views: number }[];
  /** Lifetime, with the views counted before there were days to put them on. */
  totals: { slug: string; views: number }[];
};

/** What post_like_report() in supabase/add_post_likes.sql returns. */
export type LikeReport = {
  days: { day: DateKey; slug: string; likes: number }[];
  /** Lifetime, with the likes from before there were days to put them on. */
  totals: { slug: string; likes: number }[];
};

/** The lengths the page offers. The report goes back twice the longest. */
export const RANGES = [7, 28, 90, 365] as const;
export type RangeDays = (typeof RANGES)[number];

export type ViewStats = {
  total: number;
  /** The same number of days just before. */
  previous: number;
  /** 0.2 is 20% more than before; null when there was nothing before. */
  change: number | null;
  lifetime: number;
  series: { day: DateKey; views: number }[];
  posts: { slug: string; views: number }[];
  sources: { source: string; views: number }[];
};

const HOUR_MS = 60 * 60 * 1000;
/** Vietnam has one time zone and no summer time. */
const VIETNAM_MS = 7 * HOUR_MS;

/** The day it is in Vietnam, wherever this runs. */
export function vietnamDay(now: Date): DateKey {
  return new Date(now.getTime() + VIETNAM_MS).toISOString().slice(0, 10);
}

/** The time it is in Vietnam, as "09:40". */
export function vietnamTime(now: Date): string {
  return new Date(now.getTime() + VIETNAM_MS).toISOString().slice(11, 16);
}

const sum = (rows: { views: number }[]) => rows.reduce((n, row) => n + row.views, 0);

/** Adds the views up by `key`, the highest first. */
function rank<T extends { views: number }>(rows: T[], key: (row: T) => string): [string, number][] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + row.views);
  return [...totals].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

/** The numbers for the last `days` days, today included. `slug` null means every post. */
export function viewStats(
  report: ViewReport,
  { days, slug, today }: { days: number; slug: string | null; today: DateKey },
): ViewStats {
  const mine = <T extends { slug: string }>(rows: T[]) =>
    slug === null ? rows : rows.filter((row) => row.slug === slug);
  const first = addDaysToKey(today, 1 - days);
  const before = addDaysToKey(first, -days);

  const all = mine(report.days);
  const current = all.filter((row) => row.day >= first && row.day <= today);
  const total = sum(current);
  const previous = sum(all.filter((row) => row.day >= before && row.day < first));

  const perDay = new Map(rank(current, (row) => row.day));
  return {
    total,
    previous,
    change: previous === 0 ? null : (total - previous) / previous,
    lifetime: sum(mine(report.totals)),
    series: Array.from({ length: days }, (_, i) => {
      const day = addDaysToKey(first, i);
      return { day, views: perDay.get(day) ?? 0 };
    }),
    posts: rank(current, (row) => row.slug).map(([slug, views]) => ({ slug, views })),
    sources: rank(current, (row) => row.source).map(([source, views]) => ({ source, views })),
  };
}

export type LikeStats = {
  total: number;
  lifetime: number;
  /** The likes of each post in the period. */
  posts: Map<string, number>;
};

/** The likes of the same days as viewStats(). */
export function likeStats(
  report: LikeReport,
  { days, slug, today }: { days: number; slug: string | null; today: DateKey },
): LikeStats {
  const first = addDaysToKey(today, 1 - days);
  const mine = (row: { slug: string }) => slug === null || row.slug === slug;
  const posts = new Map<string, number>();
  let total = 0;
  for (const row of report.days) {
    if (!mine(row) || row.day < first || row.day > today) continue;
    posts.set(row.slug, (posts.get(row.slug) ?? 0) + row.likes);
    total += row.likes;
  }
  return { total, lifetime: report.totals.filter(mine).reduce((n, row) => n + row.likes, 0), posts };
}

/** The last 48 hours, the current one last. */
export function lastHours(
  report: ViewReport,
  slug: string | null,
  now: Date,
): { hour: string; views: number }[] {
  const current = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  const perHour = new Map<number, number>();
  for (const row of report.hours) {
    if (slug !== null && row.slug !== slug) continue;
    const at = Date.parse(row.hour);
    perHour.set(at, (perHour.get(at) ?? 0) + row.views);
  }
  return Array.from({ length: 48 }, (_, i) => {
    const at = current - (47 - i) * HOUR_MS;
    return { hour: new Date(at).toISOString(), views: perHour.get(at) ?? 0 };
  });
}

/** Up to five whole numbers from 0, with clean steps, the last one at or above `max`. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  let step = 1;
  for (let i = 0; max / step > 4; i += 1) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
