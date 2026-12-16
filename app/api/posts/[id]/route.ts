import { updatePost, type PostPatch } from "@/lib/post-store";
import { refreshPublicPages } from "@/lib/public-cache";
import {
  createSupabaseServerClient,
  getUser,
  isAdmin,
} from "@/lib/supabase-server";
import { NextRequest, NextResponse } from "next/server";

type RouteParams = {
  params: Promise<{ id: string }>;
};

const isString = (value: unknown): value is string => typeof value === "string";
const isStringOrNull = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

/**
 * What each field of the body must be. The text fields of a post, which an
 * old tab can overwrite, need the version; the two visibility fields do not,
 * because the post list sends them alone and they never carry text.
 */
const FIELDS = [
  { key: "title", ok: isString, versioned: true },
  { key: "slug", ok: isString, versioned: true },
  { key: "description", ok: isStringOrNull, versioned: true },
  { key: "content", ok: isStringOrNull, versioned: true },
  { key: "tags", ok: isStringOrNull, versioned: true },
  { key: "type", ok: isString, versioned: true },
  { key: "guide_section", ok: isStringOrNull, versioned: true },
  {
    key: "guide_order",
    ok: (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value)),
    versioned: true,
  },
  { key: "is_published", ok: (value: unknown) => typeof value === "boolean", versioned: false },
  { key: "deleted_at", ok: isStringOrNull, versioned: false },
] as const;

/**
 * The patch is the fields the body has, and nothing else: the editor sends the
 * whole post (`id`, `views`, ...), and a field that is left out is left alone.
 * An empty `content` still clears the content, as it always did.
 */
function readPatch(
  body: Record<string, unknown>,
): { patch: PostPatch; needsVersion: boolean } | { error: string } {
  const patch: Record<string, unknown> = {};
  let needsVersion = false;
  for (const { key, ok, versioned } of FIELDS) {
    if (!(key in body) || body[key] === undefined) continue;
    if (!ok(body[key])) return { error: `Field "${key}" has the wrong type` };
    patch[key] = key === "content" ? body[key] || null : body[key];
    needsVersion ||= versioned;
  }
  if (Object.keys(patch).length === 0) return { error: "Nothing to update" };
  return { patch: patch as PostPatch, needsVersion };
}

// GET /api/posts/[id]
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  // Nothing in the app calls this, but left open it hands the raw `content` of
  // any published post to whoever has its id, private notes included, which the
  // public pages strip out. Same gate as PUT and DELETE below.
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await isAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("blogs")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  return NextResponse.json(data);
}

// PUT /api/posts/[id]
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await isAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body is not valid JSON" }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
  }

  const read = readPatch(body as Record<string, unknown>);
  if ("error" in read) {
    return NextResponse.json({ error: read.error }, { status: 400 });
  }
  const { patch, needsVersion } = read;

  const sentVersion = (body as { expected_updated_at?: unknown }).expected_updated_at;
  const expectedUpdatedAt =
    typeof sentVersion === "string" && sentVersion !== "" ? sentVersion : undefined;

  // A tab opened before the version existed sends text without one. Writing it
  // would be the overwrite this check exists to stop.
  if (needsVersion && expectedUpdatedAt === undefined) {
    return NextResponse.json(
      {
        error:
          "Tab này mở từ trước và thiếu phiên bản của bài viết nên không lưu được. Hãy tải lại trang, rồi lưu lại.",
        code: "version_required",
      },
      { status: 409 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const result = await updatePost(supabase, id, patch, expectedUpdatedAt);

  switch (result.status) {
    case "ok": {
      const { post } = result;
      // The post is live now, or this write moved it in or out of view.
      const live = post.is_published && !post.deleted_at;
      if (live || "is_published" in patch || "deleted_at" in patch) refreshPublicPages();
      return NextResponse.json(post);
    }
    case "conflict":
      // A 409 always means "reload": the post has another version than this tab's.
      return NextResponse.json(
        {
          error: "Bài viết đã được sửa ở nơi khác. Hãy tải lại trang để lấy bản mới nhất.",
          code: "changed_elsewhere",
          updated_at: result.updatedAt,
        },
        { status: 409 },
      );
    case "not_found":
      return NextResponse.json({ error: "Không tìm thấy bài viết." }, { status: 404 });
    case "slug_taken":
      return NextResponse.json(
        { error: "Slug này đã có bài khác dùng. Hãy chọn slug khác.", code: "slug_taken" },
        { status: 400 },
      );
    case "refused":
      return NextResponse.json(
        { error: "Cơ sở dữ liệu từ chối việc ghi. Hãy đăng nhập lại bằng tài khoản admin." },
        { status: 403 },
      );
    case "error":
      console.error("[posts PUT] supabase error:", result.message);
      return NextResponse.json({ error: result.message }, { status: 500 });
  }
}

// DELETE /api/posts/[id]
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const { id } = await params;

  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = await isAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const isPermanent = searchParams.get("permanent") === "true";

  const supabase = await createSupabaseServerClient();
  let error;

  if (isPermanent) {
    const { error: deleteError } = await supabase
      .from("blogs")
      .delete()
      .eq("id", id);
    error = deleteError;
  } else {
    const { error: updateError } = await supabase
      .from("blogs")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    error = updateError;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  refreshPublicPages();
  return NextResponse.json({ success: true });
}
