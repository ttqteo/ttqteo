import { supabasePublic } from "@/lib/supabase-public";
import { NextResponse, type NextRequest } from "next/server";

/** Longer than any slug the site makes. */
const MAX_SLUG = 300;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// POST /api/likes { slug, id, liked }: a like from <LikeButton>, or with `liked`
// false the same like taken back. The admin's own likes count: a click is meant,
// where a view is not.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const slug: unknown = body?.slug;
  const id: unknown = body?.id;
  const liked: unknown = body?.liked;
  if (
    typeof slug !== "string" ||
    slug === "" ||
    slug.length > MAX_SLUG ||
    typeof id !== "string" ||
    !UUID.test(id) ||
    typeof liked !== "boolean"
  ) {
    return NextResponse.json({ error: "Missing slug, id or liked" }, { status: 400 });
  }

  // `next dev` runs on the real database.
  if (process.env.NODE_ENV !== "development") {
    const { data: saved, error } = await supabasePublic.rpc("set_post_like", {
      post_slug: slug,
      like_id: id,
      liked,
    });
    if (error) {
      console.error("[likes] not saved, was supabase/add_post_likes.sql run?", error.message);
      return NextResponse.json({ error: "Not saved" }, { status: 502 });
    }
    if (!saved) {
      console.warn("[likes] not saved, no published post has this slug or it is at the limit:", slug);
      return NextResponse.json({ error: "Not saved" }, { status: 404 });
    }
  }
  return new NextResponse(null, { status: 204 });
}
