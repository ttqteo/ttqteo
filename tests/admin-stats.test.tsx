import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LikeReport, ViewReport } from "@/lib/view-stats";

const { rpc, isAdmin } = vi.hoisted(() => ({ rpc: vi.fn(), isAdmin: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({
  getUser: async () => ({ id: "u1" }),
  isAdmin,
  createSupabaseServerClient: async () => ({ rpc }),
}));
vi.mock("@/lib/posts", () => ({
  getAllPosts: async () => [
    { slug: "java-oop", title: "Java OOP" },
    { slug: "hash", title: "Consistent hashing" },
    { slug: "never-read", title: "Never read" },
  ],
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

import AdminStatsPage from "@/app/admin/stats/page";

// 29 December 2026, 09:40 in Vietnam.
const NOW = new Date("2026-12-29T02:40:00Z");

const report: ViewReport = {
  days: [
    { day: "2026-12-29", slug: "java-oop", source: "search", views: 8 },
    { day: "2026-12-28", slug: "hash", source: "direct", views: 4 },
    // In the 28 days before the last 28, and in the last 90.
    { day: "2026-11-20", slug: "java-oop", source: "social", views: 10 },
  ],
  hours: [{ hour: "2026-12-29T02:00:00+00:00", slug: "java-oop", views: 3 }],
  totals: [
    { slug: "java-oop", views: 1218 },
    { slug: "hash", views: 4 },
    { slug: "deleted-post", views: 1 },
  ],
};

const likes: LikeReport = {
  days: [
    { day: "2026-12-29", slug: "java-oop", likes: 5 },
    // Liked in a tab that was left open: no view in the same period.
    { day: "2026-12-27", slug: "never-read", likes: 1 },
    { day: "2026-11-20", slug: "java-oop", likes: 2 },
  ],
  totals: [
    { slug: "java-oop", likes: 11 },
    { slug: "never-read", likes: 1 },
  ],
};

type Answer = { data: unknown; error: { code: string; message: string } | null };
const answers: Record<string, Answer> = {};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  isAdmin.mockResolvedValue(true);
  answers.post_view_report = { data: report, error: null };
  answers.post_like_report = { data: likes, error: null };
  rpc.mockReset().mockImplementation(async (name: string) => answers[name]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const region = (name: string) => within(screen.getByRole("region", { name }));

describe("/admin/stats", () => {
  it("opens on the last 28 days of every post", async () => {
    render(await AdminStatsPage());
    expect(rpc).toHaveBeenCalledWith("post_view_report");
    expect(screen.getByRole("button", { name: "28 days" })).toHaveAttribute("aria-pressed", "true");
    expect(region("Views").getByText("12")).toBeInTheDocument();
    expect(region("Views").getByText(/20% more than the 28 days before/)).toBeInTheDocument();
    expect(region("Last 48 hours").getByText("3")).toBeInTheDocument();
    expect(region("Lifetime").getByText("1,223")).toBeInTheDocument();
  });

  it("ranks the posts by title and the places readers came from", async () => {
    render(await AdminStatsPage());
    const text = (name: string) => region(name).getAllByRole("listitem").map((li) => li.textContent);
    expect(text("Top posts")).toEqual([
      "Java OOP5 likes8 views",
      "Consistent hashing0 likes4 views",
      "Never read1 like0 views",
    ]);
    expect(text("Where readers came from")).toEqual(["Search engines8", "Direct or unknown4"]);
  });

  it("names a paper by its title and links to its page, not to /blog", async () => {
    const paper = { slug: "research/aamas2027-findings", views: 9 };
    answers.post_view_report = {
      data: { ...report, days: [{ day: "2026-12-29", source: "direct", ...paper }], totals: [paper] },
      error: null,
    };
    render(await AdminStatsPage());
    fireEvent.click(region("Top posts").getByRole("button", { name: /^Measuring What the LLM Adds/ }));
    expect(screen.getByRole("link", { name: "Open the post" })).toHaveAttribute(
      "href",
      "/research/aamas2027-findings",
    );
  });

  it("links a post to /blog", async () => {
    render(await AdminStatsPage());
    fireEvent.click(region("Top posts").getByRole("button", { name: /Java OOP/ }));
    expect(screen.getByRole("link", { name: "Open the post" })).toHaveAttribute("href", "/blog/java-oop");
  });

  it("changes every number with the range", async () => {
    render(await AdminStatsPage());
    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    expect(region("Views").getByText("22")).toBeInTheDocument();
    expect(region("Views").getByText("No views in the 90 days before")).toBeInTheDocument();
    expect(region("Where readers came from").getByText("Social media")).toBeInTheDocument();
  });

  it("shows one post after a click on it, and goes back to all", async () => {
    render(await AdminStatsPage());
    fireEvent.click(region("Top posts").getByRole("button", { name: /Consistent hashing/ }));
    // The big number, not the label on the axis of the chart that says the same.
    expect(region("Views").getByText("4", { selector: "p" })).toBeInTheDocument();
    expect(region("Last 48 hours").getByText("0", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Top posts" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open the post" })).toHaveAttribute("href", "/blog/hash");

    fireEvent.change(screen.getByRole("combobox", { name: "Post" }), { target: { value: "" } });
    expect(region("Views").getByText("12")).toBeInTheDocument();
  });

  it("offers every post with a view or a like, by its slug when it is gone", async () => {
    render(await AdminStatsPage());
    const options = within(screen.getByRole("combobox", { name: "Post" })).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "All posts",
      "Consistent hashing",
      "deleted-post",
      "Java OOP",
      "Never read",
    ]);
  });

  it("reads a day out of the chart with the arrow keys", async () => {
    render(await AdminStatsPage());
    const chart = screen.getByRole("group", { name: "Views per day" });
    fireEvent.focus(chart);
    expect(within(chart).getByRole("status")).toHaveTextContent("8 views29 Dec 2026");
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(within(chart).getByRole("status")).toHaveTextContent("4 views28 Dec 2026");
    fireEvent.blur(chart);
    expect(within(chart).getByRole("status")).toBeEmptyDOMElement();
  });

  it("counts the likes of the range, and of all time next to the views", async () => {
    render(await AdminStatsPage());
    expect(region("Likes").getByText("6")).toBeInTheDocument();
    expect(region("Lifetime").getByText("12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    expect(region("Likes").getByText("8")).toBeInTheDocument();
    fireEvent.click(region("Top posts").getByRole("button", { name: /Never read/ }));
    expect(region("Likes").getByText("1")).toBeInTheDocument();
    expect(region("Lifetime").getByText("0")).toBeInTheDocument();
  });

  it("shows the views, and which file to run, when the database does not have the likes yet", async () => {
    answers.post_like_report = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    render(await AdminStatsPage());
    expect(region("Views").getByText("12")).toBeInTheDocument();
    expect(region("Likes").getByText("supabase/add_post_likes.sql")).toBeInTheDocument();
    expect(region("Top posts").getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Java OOP8",
      "Consistent hashing4",
    ]);
  });

  it("says which file to run when the database does not have the report yet", async () => {
    answers.post_view_report = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    render(await AdminStatsPage());
    expect(screen.getByText("supabase/add_post_views.sql")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Views" })).toBeNull();
  });

  it("fails on any other error, never shows it as no views or no likes", async () => {
    for (const name of ["post_view_report", "post_like_report"]) {
      const answer = answers[name];
      answers[name] = { data: null, error: { code: "XX000", message: `${name} is down` } };
      await expect(AdminStatsPage()).rejects.toThrow(`${name} is down`);
      answers[name] = answer;
    }
  });

  it("sends anybody else to /admin and reads nothing", async () => {
    isAdmin.mockResolvedValue(false);
    await expect(AdminStatsPage()).rejects.toThrow("NEXT_REDIRECT /admin");
    expect(rpc).not.toHaveBeenCalled();
  });
});
