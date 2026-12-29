import { getAllPosts } from "@/lib/posts";
import { createSupabaseServerClient, getUser, isAdmin } from "@/lib/supabase-server";
import type { LikeReport, ViewReport } from "@/lib/view-stats";
import { redirect } from "next/navigation";
import { StatsPage } from "./stats-page";

export const dynamic = "force-dynamic";

/** null when the SQL file that makes the function was never run (the API does not know it). */
async function loadReport<T>(name: string): Promise<T | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(name);
  if (error?.code === "PGRST202") return null;
  // Not an empty page: that would read as "nobody came".
  if (error) throw new Error(`[stats] supabase error: ${error.message}`);
  return data as T;
}

/** The views and likes of the posts, from <ViewTracker> and <LikeButton>. For the admin only. */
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
      titles={Object.fromEntries(posts.map((post) => [post.slug, post.title]))}
      now={new Date().toISOString()}
    />
  );
}
