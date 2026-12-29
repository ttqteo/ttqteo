import { paperViewSlug } from "@/data/papers";
import { publications } from "@/data/research";
import { getAllPosts } from "@/lib/posts";
import { getUser, isAdmin } from "@/lib/supabase-server";
import type { LikeReport, ViewReport } from "@/lib/view-stats";
import { redirect } from "next/navigation";
import { loadReport } from "./load-report";
import { StatsPage } from "./stats-page";

export const dynamic = "force-dynamic";

/** The views and likes of the posts, and the views of the papers, from <ViewTracker> and <LikeButton>. For the admin only. */
export default async function AdminStatsPage() {
  // /admin already renders the sign-in and unauthorized screens.
  if (!(await getUser()) || !(await isAdmin())) redirect("/admin");

  const [report, likes, posts] = await Promise.all([
    loadReport<ViewReport>("post_view_report"),
    loadReport<LikeReport>("post_like_report"),
    getAllPosts(),
  ]);
  if (!report) {
    return (
      <div className="mx-auto max-w-2xl px-2 pb-8 pt-12 sm:px-4">
        <h1 className="font-serif text-2xl">Stats</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          The database does not count views yet. Run{" "}
          <code className="font-mono text-foreground">supabase/add_post_views.sql</code> in the
          Supabase SQL Editor, then reload this page.
        </p>
      </div>
    );
  }

  return (
    <StatsPage
      report={report}
      likes={likes}
      titles={Object.fromEntries([
        ...posts.map((post) => [post.slug, post.title]),
        ...publications.map((paper) => [paperViewSlug(paper.id), paper.title]),
      ])}
      now={new Date().toISOString()}
    />
  );
}
