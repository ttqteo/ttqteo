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
  /** Not there in a database that has not got the column yet. */
  format?: string;
};

export type PostPatch = Partial<Omit<PostRow, "id" | "created_at" | "updated_at">>;

export type PostWrite =
  | { status: "ok"; post: PostRow }
  | { status: "conflict"; updatedAt: string }
  | { status: "not_found" }
  | { status: "slug_taken" }
  | { status: "refused" }
  // `connection` is set when no answer of the database came back (the client
  // threw, or the failure was the network's), so the write may have landed.
  | { status: "error"; message: string; connection?: true };

/** Postgres: unique_violation. `blogs` has one unique column besides the key, the slug. */
const UNIQUE_VIOLATION = "23505";
/** Postgres: insufficient_privilege, which is what a row level security check that fails on a write says. */
const POLICY_VIOLATION = "42501";

/** The client's own words for a network failure, as supabase-js puts them in `message`. */
const NETWORK_FAILURE = /^(TypeError|FetchError|AbortError|TimeoutError)\b/;

type DbError = { message: string; code?: string };

/**
 * Whether an error is not an answer of the database. Every error that
 * PostgREST sends carries a code, so one without it is a gateway's page, and
 * one in the client's own words is the network failing.
 */
export function gaveNoAnswer(error: DbError): boolean {
  return !error.code || NETWORK_FAILURE.test(error.message);
}

function failure(error: DbError): PostWrite {
  if (error.code === UNIQUE_VIOLATION) return { status: "slug_taken" };
  if (error.code === POLICY_VIOLATION) return { status: "refused" };
  if (gaveNoAnswer(error)) return { status: "error", message: error.message, connection: true };
  return { status: "error", message: error.message };
}

function thrown(error: unknown): PostWrite {
  return {
    status: "error",
    message: error instanceof Error ? error.message : String(error),
    connection: true,
  };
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
 * When a write that returned no row and no error left nothing to say why,
 * reads the post's `updated_at` to tell the causes apart: nothing there
 * (`not_found`), or there and unchanged, which can only be the table policy
 * saying no (`refused`). With `expectedUpdatedAt` a row that has another
 * `updated_at` is a `conflict`.
 */
async function whyNothingChanged(
  supabase: SupabaseClient,
  id: string,
  expectedUpdatedAt?: string,
): Promise<PostWrite> {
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
}

/**
 * Writes the keys in `patch` to the post, and sets `updated_at` itself.
 * `format` is dropped: a post's kind is set when it is created and never changes.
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
    const payload = {
      ...changes({ ...patch, format: undefined }),
      updated_at: new Date().toISOString(),
    };

    let update = supabase.from("blogs").update(payload).eq("id", id);
    if (expectedUpdatedAt !== undefined) {
      update = update.eq("updated_at", expectedUpdatedAt);
    }
    const { data, error } = await update.select();
    if (error) return failure(error);
    if (data && data.length > 0) return { status: "ok", post: data[0] as PostRow };
    return await whyNothingChanged(supabase, id, expectedUpdatedAt);
  } catch (error) {
    return thrown(error);
  }
}

/**
 * Removes the post for good, and returns the row that went. It is `ok` only
 * when a row went: no row and no error is told apart as `updatePost` does,
 * `not_found` for no post with that id in view, `refused` for a post that is
 * there and stayed, which is the table policy saying no.
 */
export async function deletePost(supabase: SupabaseClient, id: string): Promise<PostWrite> {
  try {
    const { data, error } = await supabase.from("blogs").delete().eq("id", id).select();
    if (error) return failure(error);
    if (data && data.length > 0) return { status: "ok", post: data[0] as PostRow };
    return await whyNothingChanged(supabase, id);
  } catch (error) {
    return thrown(error);
  }
}

/**
 * What a new post is made of. There is no `is_published`: it is not a field of
 * the post, and a new post is a draft unless the caller says `publish`.
 */
export type NewPost = {
  slug: string;
  title: string;
  content: string;
  type: string;
  description?: string | null;
  tags?: string | null;
  guide_section?: string | null;
  guide_order?: number | null;
  /** Only for an HTML post. A normal insert does not name the column. */
  format?: "html";
};

/**
 * Inserts a post with `userId` as its author, and returns the row as the
 * database wrote it, so its `updated_at` is the version for the next write.
 * It is a draft, unless `options.publish` is true: only the editor's route
 * passes that (its Publish button on a new post), and the MCP tools never do.
 *
 * One insert with the fields that were given: a column the database does not
 * know is an `error`, and nothing is dropped and tried again.
 *
 * No row back and no error is the table policy hiding the new row, which is
 * `refused`, and not a success. A taken slug is `slug_taken`, also when the
 * post that holds it is in the trash.
 */
export async function insertPost(
  supabase: SupabaseClient,
  userId: string,
  post: NewPost,
  options: { publish?: boolean } = {},
): Promise<PostWrite> {
  try {
    // After the spread, so neither can come from the post.
    const payload = {
      ...changes(post),
      is_published: options.publish === true,
      author_id: userId,
    };
    const { data, error } = await supabase.from("blogs").insert(payload).select();
    if (error) return failure(error);
    const row = data?.[0] as PostRow | undefined;
    return row ? { status: "ok", post: row } : { status: "refused" };
  } catch (error) {
    return thrown(error);
  }
}
