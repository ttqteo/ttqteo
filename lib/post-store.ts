import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The one place a post row is written. `PUT /api/posts/[id]` and the MCP tools
 * both go through it, so the version check and the "write only what was sent"
 * rule cannot differ between them.
 */

export type PostRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  content: string | null;
  is_published: boolean;
  type: string;
  tags: string | null;
  guide_section: string | null;
  guide_order: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

export type PostPatch = Partial<Omit<PostRow, "id" | "created_at" | "updated_at">>;

export type PostWrite =
  | { status: "ok"; post: PostRow }
  | { status: "conflict"; updatedAt: string }
  | { status: "not_found" }
  | { status: "slug_taken" }
  | { status: "refused" }
  | { status: "error"; message: string };

/** Postgres: unique_violation. `blogs` has one unique column besides the key, the slug. */
const UNIQUE_VIOLATION = "23505";

type DbError = { message: string; code?: string };

function failure(error: DbError): PostWrite {
  if (error.code === UNIQUE_VIOLATION) return { status: "slug_taken" };
  return { status: "error", message: error.message };
}

/** The keys that are in the patch. A key set to `undefined` is not in it; `null` and `""` are. */
function changes(patch: PostPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    // Not columns a caller may write, whatever the type says at runtime.
    if (key === "id" || key === "created_at" || key === "updated_at") continue;
    out[key] = value;
  }
  return out;
}

/**
 * Writes the keys in `patch` to the post, and sets `updated_at` itself.
 *
 * With `expectedUpdatedAt` the version check is a filter on the same update
 * statement, so a write that lands between a read and this write is not
 * overwritten. The string goes to the database as it came: `updated_at` has
 * microseconds, and a trip through `Date` would cut them and never match.
 *
 * When no row changes the row is read again, to tell three causes apart:
 * nothing there (`not_found`), another `updated_at` (`conflict`), or the same
 * one, which can only be the table policy saying no (`refused`).
 */
export async function updatePost(
  supabase: SupabaseClient,
  id: string,
  patch: PostPatch,
  expectedUpdatedAt?: string,
): Promise<PostWrite> {
  try {
    const payload = { ...changes(patch), updated_at: new Date().toISOString() };

    let update = supabase.from("blogs").update(payload).eq("id", id);
    if (expectedUpdatedAt !== undefined) {
      update = update.eq("updated_at", expectedUpdatedAt);
    }
    const { data, error } = await update.select();
    if (error) return failure(error);
    if (data && data.length > 0) return { status: "ok", post: data[0] as PostRow };

    const { data: current, error: readError } = await supabase
      .from("blogs")
      .select("updated_at")
      .eq("id", id);
    if (readError) return failure(readError);

    const row = current?.[0] as { updated_at: string } | undefined;
    if (!row) return { status: "not_found" };
    if (expectedUpdatedAt !== undefined && row.updated_at !== expectedUpdatedAt) {
      return { status: "conflict", updatedAt: row.updated_at };
    }
    return { status: "refused" };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : String(error) };
  }
}
