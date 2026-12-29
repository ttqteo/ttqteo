import { getAllPosts, getSupabasePosts, type UnifiedPost } from "@/lib/posts";
import { getUser } from "@/lib/supabase-server";
import type { ViewReport } from "@/lib/view-stats";
import { cache } from "react";
import { loadReport } from "./stats/load-report";

/**
 * The sidebar and the table each await this independently so they can stream as
 * two separate Suspense boundaries. `cache` keeps that from turning into two
 * round-trips to Supabase per request.
 */
export const loadAdminPosts = cache(
  async (): Promise<{ active: UnifiedPost[]; trash: UnifiedPost[] }> => {
    const [active, trash] = await Promise.all([
      getAllPosts({ view: "active" }),
      getSupabasePosts("trash"),
    ]);

    // TEMPORARY diagnostic for the intermittent "no supabase posts" report.
    // Every active supabase row is a draft, and RLS hides drafts from anon, so
    // a render that still knows who you are but comes back with 0 supabase rows
    // means this request's query client lost the session while `getUser()` kept
    // it. Anon's fingerprint is exactly `sb=0 trash=7`.
    const user = await getUser();
    const sb = active.filter((p) => p.source === "supabase").length;
    console.log(
      `[admin-diag] user=${user?.email ?? "NONE"} sb=${sb} mdx=${active.length - sb} trash=${trash.length}`,
    );

    return { active, trash };
  },
);

/**
 * The lifetime views of each post, by slug: the same numbers as /admin/stats.
 * null when there are none to show. An error ends here, because the list of
 * posts has to open without them.
 */
export async function loadPostViews(): Promise<Record<string, number> | null> {
  try {
    const report = await loadReport<ViewReport>("post_view_report");
    return report && Object.fromEntries(report.totals.map((row) => [row.slug, row.views]));
  } catch (error) {
    console.error("[admin] the post list has no views:", error instanceof Error ? error.message : String(error));
    return null;
  }
}
