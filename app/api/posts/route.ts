import {
  createSupabaseServerClient,
  getUser,
  isAdmin,
} from "@/lib/supabase-server";
import { insertPost } from "@/lib/post-store";
import { failedWrite, refusedHtmlPost } from "@/lib/post-write-response";
import { refreshPublicPages } from "@/lib/public-cache";
import { safeFetch } from "@/lib/supabase-safe-fetch";
import { NextRequest, NextResponse } from "next/server";

// GET /api/posts - List all posts (for admin)
export async function GET() {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await isAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();

  // Use safeFetch to prevent timeout errors
  const result = await safeFetch(async () => {
    const { data, error } = await supabase
      .from("blogs")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) throw error;
    return data;
  });

  if (!result.success) {
    // Return 503 (Service Unavailable) instead of 500 when DB is waking up
    const status = result.error === "timeout" ? 503 : 500;
    return NextResponse.json(
      {
        error: result.message,
        code: result.error
      },
      { status }
    );
  }

  return NextResponse.json(result.data);
}

// POST /api/posts - Create new post
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await isAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // The same two answers as PUT: a body that is not a JSON object is a 400 with
  // an `error` and no query, not an exception.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body is not valid JSON" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }
  const { title, slug, description, content, is_published, type, format, tags, guide_section, guide_order } =
    body as {
      format?: unknown;
      title?: string;
      slug?: string;
      description?: string | null;
      content?: string | null;
      is_published?: unknown;
      type?: string | null;
      tags?: unknown;
      guide_section?: string | null;
      guide_order?: number | null;
    };

  if (!title || !slug) {
    return NextResponse.json(
      { error: "Title and slug are required" },
      { status: 400 }
    );
  }

  if (format !== undefined && format !== "normal" && format !== "html") {
    return NextResponse.json({ error: "Định dạng bài viết không hợp lệ." }, { status: 400 });
  }
  const isHtml = format === "html";
  if (isHtml) {
    const refused = refusedHtmlPost(type, content);
    if (refused) return refused;
  }

  const supabase = await createSupabaseServerClient();

  // One insert with the fields the body sends, with no timer and no retry with
  // fewer columns: a write that is cut short may still land, and one that drops
  // a field is not the post the author wrote. The editor's Publish button on a
  // new post is the one caller that may publish at once.
  const result = await insertPost(
    supabase,
    user.id,
    {
      title,
      slug,
      description,
      content: content || "",
      type: type || "article",
      tags: typeof tags === "string" ? tags : undefined,
      guide_section,
      guide_order,
      format: isHtml ? "html" : undefined,
    },
    { publish: is_published === true },
  );

  if (result.status !== "ok") return failedWrite(result, "posts POST");

  // A draft is not visible to readers, so it refreshes nothing.
  if (result.post.is_published) refreshPublicPages();

  return NextResponse.json(result.post);
}
