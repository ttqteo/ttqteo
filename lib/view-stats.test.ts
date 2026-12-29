import { describe, expect, it } from "vitest";
import {
  axisTicks,
  lastHours,
  likeStats,
  vietnamDay,
  vietnamTime,
  viewStats,
  type LikeReport,
  type ViewReport,
} from "@/lib/view-stats";

const day = (day: string, slug: string, source: string, views: number) => ({ day, slug, source, views });

const report: ViewReport = {
  days: [
    day("2026-12-29", "a", "search", 3),
    day("2026-12-29", "b", "direct", 1),
    day("2026-12-23", "a", "direct", 2),
    // The seven days before.
    day("2026-12-22", "a", "search", 4),
    day("2026-12-16", "b", "search", 1),
    // Older than both.
    day("2026-12-15", "a", "search", 50),
  ],
  hours: [
    { hour: "2026-12-29T02:00:00+00:00", slug: "a", views: 2 },
    { hour: "2026-12-29T02:00:00+00:00", slug: "b", views: 1 },
    { hour: "2026-12-27T03:00:00+00:00", slug: "a", views: 5 },
    { hour: "2026-12-27T02:00:00+00:00", slug: "a", views: 9 },
  ],
  totals: [
    { slug: "a", views: 63 },
    { slug: "b", views: 2 },
  ],
};
const week = (slug: string | null = null) => viewStats(report, { days: 7, slug, today: "2026-12-29" });

describe("viewStats", () => {
  it("has one point for each day up to today, with 0 for a quiet day", () => {
    const { series } = week();
    expect(series.map((p) => p.day)).toEqual([
      "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29",
    ]);
    expect(series.map((p) => p.views)).toEqual([2, 0, 0, 0, 0, 0, 4]);
  });

  it("compares the total with the same number of days before", () => {
    expect(week()).toMatchObject({ total: 6, previous: 5, lifetime: 65 });
    expect(week().change).toBeCloseTo(0.2);
  });

  it("has no change to show when the period before was empty", () => {
    const stats = viewStats({ ...report, days: report.days.slice(0, 3) }, { days: 7, slug: null, today: "2026-12-29" });
    expect(stats).toMatchObject({ total: 6, previous: 0, change: null });
  });

  it("ranks the posts and the sources of the period, and leaves out the ones with none", () => {
    expect(week().posts).toEqual([
      { slug: "a", views: 5 },
      { slug: "b", views: 1 },
    ]);
    expect(week().sources).toEqual([
      { source: "direct", views: 3 },
      { source: "search", views: 3 },
    ]);
  });

  it("keeps every number to one post when asked", () => {
    const stats = week("b");
    expect(stats).toMatchObject({ total: 1, previous: 1, change: 0, lifetime: 2 });
    expect(stats.posts).toEqual([{ slug: "b", views: 1 }]);
    expect(stats.sources).toEqual([{ source: "direct", views: 1 }]);
  });
});

describe("likeStats", () => {
  const likes: LikeReport = {
    days: [
      { day: "2026-12-29", slug: "a", likes: 2 },
      { day: "2026-12-23", slug: "a", likes: 1 },
      { day: "2026-12-23", slug: "b", likes: 1 },
      { day: "2026-12-22", slug: "b", likes: 9 },
    ],
    totals: [
      { slug: "a", likes: 7 },
      { slug: "b", likes: 10 },
    ],
  };

  it("adds up the days of the period, for each post and in all", () => {
    expect(likeStats(likes, { days: 7, slug: null, today: "2026-12-29" })).toEqual({
      total: 4,
      lifetime: 17,
      posts: new Map([
        ["a", 3],
        ["b", 1],
      ]),
    });
  });

  it("keeps every number to one post when asked", () => {
    expect(likeStats(likes, { days: 7, slug: "b", today: "2026-12-29" })).toMatchObject({ total: 1, lifetime: 10 });
  });
});

describe("lastHours", () => {
  const now = new Date("2026-12-29T02:40:00Z");

  it("has 48 hours that end with this one", () => {
    const hours = lastHours(report, null, now);
    expect(hours).toHaveLength(48);
    expect(hours[47]).toEqual({ hour: "2026-12-29T02:00:00.000Z", views: 3 });
    expect(hours[0]).toEqual({ hour: "2026-12-27T03:00:00.000Z", views: 5 });
    expect(hours.reduce((n, h) => n + h.views, 0)).toBe(8);
  });

  it("can be one post", () => {
    expect(lastHours(report, "b", now)[47].views).toBe(1);
  });
});

describe("vietnamDay", () => {
  it("turns at midnight in Vietnam, wherever the server is", () => {
    expect(vietnamDay(new Date("2026-12-28T16:59:59Z"))).toBe("2026-12-28");
    expect(vietnamDay(new Date("2026-12-28T17:00:00Z"))).toBe("2026-12-29");
  });
});

describe("vietnamTime", () => {
  it("is seven hours ahead of UTC", () => {
    expect(vietnamTime(new Date("2026-12-28T17:05:00Z"))).toBe("00:05");
  });
});

describe("axisTicks", () => {
  it("steps by clean whole numbers and covers the highest value", () => {
    expect(axisTicks(0)).toEqual([0, 1]);
    expect(axisTicks(1)).toEqual([0, 1]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(axisTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(axisTicks(42)).toEqual([0, 20, 40, 60]);
    expect(axisTicks(1234)).toEqual([0, 500, 1000, 1500]);
  });
});
