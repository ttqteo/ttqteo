import { getAllPosts } from "@/lib/posts";
import { createSupabaseServerClient, getUser, isAdmin } from "@/lib/supabase-server";
import type { ViewReport } from "@/lib/view-stats";
import { redirect } from "next/navigation";
import { StatsPage } from "./stats-page";

export const dynamic = "force-dynamic";

/** null when supabase/add_post_views.sql was never run (the API does not know the function). */
async function loadReport(): Promise<ViewReport | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("post_view_report");
  if (error?.code === "PGRST202") return null;
  // Not an empty page: that would read as "nobody came".
  if (error) throw new Error(`[stats] supabase error: ${error.message}`);
  return data as ViewReport;
}

/** The views of the posts, as <ViewTracker> counts them. For the admin only. */
export default async function AdminStatsPage() {
  // /admin already renders the sign-in and unauthorized screens.
  if (!(await getUser()) || !(await isAdmin())) redirect("/admin");

  const [report, posts] = await Promise.all([loadReport(), getAllPosts()]);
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
      titles={Object.fromEntries(posts.map((post) => [post.slug, post.title]))}
      now={new Date().toISOString()}
    />
  );
}
