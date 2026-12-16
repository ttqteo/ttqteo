/**
 * Sends the saves of one editor tab, for autosave and the buttons alike.
 *
 * The version of a post is its `updated_at`, kept as the string the server
 * sent: it has microseconds, and a trip through `Date` would cut them and never
 * match. The saver is the only holder of it, and takes a new one only from a
 * good response. Never from props: `router.refresh()` can bring a newer version
 * while the text on screen is still the old one, and sending that version with
 * the old text would overwrite what changed elsewhere.
 *
 * Saves from one tab go out one at a time. A save waits for the one before it
 * and reads the version when its turn comes, so two saves started together
 * both work, and a second save right after a new post was created is a `PUT`
 * with the version from the `POST` response.
 */

export type SavedPost = {
  id: string;
  updated_at: string;
  [key: string]: unknown;
};

export type SaveResult =
  | { ok: true; post: SavedPost; created: boolean }
  /** HTTP 409: the post has another version than this tab's. */
  | { ok: false; conflict: true; code?: string; message: string }
  | { ok: false; conflict: false; status?: number; message: string };

export type PostSaver = {
  /** The id of the post, once it has one: from the start, or from the `POST` response. */
  readonly postId: string | null;
  /** The `updated_at` this tab last saw from the server, or null before the first save of a new post. */
  readonly version: string | null;
  /**
   * `fields` is the post as the body of the request wants it, without the
   * version. It is a `POST` while the post has no id, and a `PUT` after.
   */
  save(fields: Record<string, unknown>): Promise<SaveResult>;
};

type SaverStart = { postId: string | null; version: string | null };

const CONFLICT = 409;

async function errorBody(res: Response): Promise<{ message?: string; code?: string }> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown; code?: unknown };
    return {
      message:
        typeof body.error === "string"
          ? body.error
          : typeof body.message === "string"
            ? body.message
            : undefined,
      code: typeof body.code === "string" ? body.code : undefined,
    };
  } catch {
    return {};
  }
}

export function createPostSaver(
  start: SaverStart,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): PostSaver {
  let postId = start.postId;
  let version = start.version;
  // The end of the line of saves. Each save is chained to it and becomes the
  // new end. `send` never rejects, so the chain never breaks.
  let tail: Promise<unknown> = Promise.resolve();

  async function send(fields: Record<string, unknown>): Promise<SaveResult> {
    const creating = postId === null;
    try {
      const res = await fetchImpl(creating ? "/api/posts" : `/api/posts/${postId}`, {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          creating || version === null ? fields : { ...fields, expected_updated_at: version },
        ),
      });

      if (!res.ok) {
        const { message, code } = await errorBody(res);
        if (res.status === CONFLICT) {
          return {
            ok: false,
            conflict: true,
            code,
            message: message ?? "Bài viết đã được sửa ở nơi khác.",
          };
        }
        return {
          ok: false,
          conflict: false,
          status: res.status,
          message: message ?? `Failed to save (${res.status})`,
        };
      }

      const post = (await res.json().catch(() => null)) as Partial<SavedPost> | null;
      if (
        !post ||
        typeof post.updated_at !== "string" ||
        post.updated_at === "" ||
        (creating && typeof post.id !== "string")
      ) {
        // The write may have landed, but without its version the next save would
        // send an old one: it is a failure the author should see, and the next
        // save then ends in a 409 and not in an overwrite.
        return {
          ok: false,
          conflict: false,
          status: res.status,
          message: "Server không trả về phiên bản mới của bài. Hãy tải lại trang.",
        };
      }
      version = post.updated_at;
      if (creating) postId = post.id as string;
      return { ok: true, post: post as SavedPost, created: creating };
    } catch (error) {
      return {
        ok: false,
        conflict: false,
        message: error instanceof Error ? error.message : "Failed to save",
      };
    }
  }

  return {
    get postId() {
      return postId;
    },
    get version() {
      return version;
    },
    save(fields) {
      const run = tail.then(() => send(fields));
      tail = run;
      return run;
    },
  };
}
