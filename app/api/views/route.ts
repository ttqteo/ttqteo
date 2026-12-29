import { toViewSource } from "@/lib/post-views";
import { supabasePublic } from "@/lib/supabase-public";
import { isAdmin } from "@/lib/supabase-server";
import { NextResponse, userAgent, type NextRequest } from "next/server";

/** Longer than any slug the site makes. */
const MAX_SLUG = 300;

// POST /api/views { slug, source }: one view of a post, from <ViewTracker>.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const slug: unknown = body?.slug;
  if (typeof slug !== "string" || slug === "" || slug.length > MAX_SLUG) {
    return NextResponse.json({ error: "Missing slug" }, { status: 400 });
  }

  // `next dev` runs on the real database. isAdmin() asks Supabase only when the
  // request has a session, so a normal reader costs one round trip.
  const skip =
    process.env.NODE_ENV === "development" || userAgent(request).isBot || (await isAdmin());
  if (!skip) {
    const { data: counted, error } = await supabasePublic.rpc("record_post_view", {
      post_slug: slug,
      view_source: toViewSource(body.source),
    });
    if (error) {
      console.error("[views] not counted, was supabase/add_post_views.sql run?", error.message);
    } else if (!counted) {
      console.warn("[views] not counted, no published post has this slug:", slug);
    }
  }
  return new NextResponse(null, { status: 204 });
}
