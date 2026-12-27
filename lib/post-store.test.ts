import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deletePost, insertPost, updatePost, type PostRow } from "@/lib/post-store";
import { createFakeBlogs, type FakeBlogs } from "@/tests/helpers/fake-blogs";

// The version the database wrote for the seeded rows. It has microseconds, which a
// trip through `Date` would cut to milliseconds.
const V1 = "2026-10-20T03:28:47.586552+00:00";

let db: FakeBlogs;
let id: string;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T08:00:00.000Z"));
  db = createFakeBlogs();
  id = db.seed({
    id: "p1",
    slug: "2026/10/20/hello",
    title: "Hello",
    content: "<p>Hello body</p>",
    description: "About hello",
    tags: "a, b",
    is_published: false,
    updated_at: V1,
  }).id as string;
});

afterEach(() => {
  vi.useRealTimers();
});

const lastUpdate = () => db.calls.filter((call) => call.op === "update").at(-1);

describe("updatePost: what it writes", () => {
  it.each([
    ["is_published: true", { is_published: true }, { is_published: true }],
    ["is_published: false", { is_published: false }, { is_published: false }],
    ["deleted_at: null", { deleted_at: null }, { deleted_at: null }],
  ])("%s keeps the content and every other field", async (_name, patch, expected) => {
    db.seed({ id: "p2", slug: "other", content: "<p>Other</p>" });
    db.rows.find((r) => r.id === id)!.deleted_at = "2026-12-01T00:00:00.000000+00:00";
    const before = { ...db.get(id) };

    const result = await updatePost(db.client, id, patch, V1);

    expect(result.status).toBe("ok");
    const after = db.get(id)!;
    expect(after.content).toBe("<p>Hello body</p>");
    expect(after.title).toBe("Hello");
    expect(after.description).toBe("About hello");
    expect(after.tags).toBe("a, b");
    expect(after.slug).toBe("2026/10/20/hello");
    for (const [key, value] of Object.entries(expected)) expect(after[key]).toBe(value);
    expect(after.updated_at).not.toBe(before.updated_at);
  });

  it("sends only the keys that are in the patch, plus updated_at", async () => {
    await updatePost(db.client, id, { is_published: true }, V1);
    expect(Object.keys(lastUpdate()!.payload!).sort()).toEqual(["is_published", "updated_at"]);
  });

  it("leaves out a key whose value is undefined, and writes null and the empty string", async () => {
    await updatePost(
      db.client,
      id,
      { title: undefined, description: null, content: "" },
      V1,
    );
    expect(Object.keys(lastUpdate()!.payload!).sort()).toEqual([
      "content",
      "description",
      "updated_at",
    ]);
    expect(db.get(id)).toMatchObject({ title: "Hello", description: null, content: "" });
  });

  it("never writes id, created_at or a caller's updated_at", async () => {
    const patch = {
      title: "New",
      id: "other",
      created_at: "2000-01-01T00:00:00.000Z",
      updated_at: "2000-01-01T00:00:00.000Z",
    };
    await updatePost(db.client, id, patch, V1);
    expect(Object.keys(lastUpdate()!.payload!).sort()).toEqual(["title", "updated_at"]);
    expect(lastUpdate()!.payload!.updated_at).toBe("2026-12-16T08:00:00.000Z");
    expect(db.get(id)!.id).toBe("p1");
  });

  it("leaves the format alone, and writes the rest of the patch", async () => {
    db.rows.find((r) => r.id === id)!.format = "html";

    const result = await updatePost(db.client, id, { format: "normal", title: "New" }, V1);

    expect(result.status).toBe("ok");
    expect(Object.keys(lastUpdate()!.payload!).sort()).toEqual(["title", "updated_at"]);
    expect(db.get(id)).toMatchObject({ format: "html", title: "New" });
  });

  it("sets updated_at itself, to the time of the write", async () => {
    const result = await updatePost(db.client, id, { title: "New" }, V1);
    expect(result.status === "ok" && result.post.updated_at).toBe(
      "2026-12-16T08:00:00.000000+00:00",
    );
  });

  it("writes without a version when none is given", async () => {
    const result = await updatePost(db.client, id, { is_published: true });
    expect(result.status).toBe("ok");
    expect(lastUpdate()!.filters).toEqual([{ column: "id", op: "eq", value: id }]);
  });
});

describe("updatePost: the version check", () => {
  it("writes nothing and says conflict when the version is old", async () => {
    vi.setSystemTime(new Date("2026-12-16T09:00:00.000Z"));
    await updatePost(db.client, id, { content: "<p>Claude</p>" }, V1);
    const rowAfterClaude = { ...db.get(id) };

    const result = await updatePost(db.client, id, { content: "<p>Old tab</p>" }, V1);

    expect(result).toEqual({ status: "conflict", updatedAt: rowAfterClaude.updated_at });
    expect(db.get(id)).toEqual(rowAfterClaude);
  });

  it("writes on the current version, and the version it returns works for the next write", async () => {
    const first = await updatePost(db.client, id, { title: "One" }, V1);
    expect(first.status).toBe("ok");
    const v2 = (first as { post: PostRow }).post.updated_at;
    expect(v2).not.toBe(V1);

    vi.setSystemTime(new Date("2026-12-16T08:00:05.000Z"));
    const second = await updatePost(db.client, id, { title: "Two" }, v2);
    expect(second.status).toBe("ok");
    const v3 = (second as { post: PostRow }).post.updated_at;
    expect(v3).not.toBe(v2);
    expect(db.get(id)!.title).toBe("Two");

    // The first version is now old.
    expect((await updatePost(db.client, id, { title: "Three" }, v2)).status).toBe("conflict");
    expect(db.get(id)!.title).toBe("Two");
  });

  it("puts the version in the same update statement, as the string it was given", async () => {
    await updatePost(db.client, id, { title: "New" }, V1);
    expect(db.calls.filter((call) => call.op === "update")).toHaveLength(1);
    expect(lastUpdate()!.filters).toEqual([
      { column: "id", op: "eq", value: id },
      { column: "updated_at", op: "eq", value: V1 },
    ]);
  });

  it("does not match a version that lost its microseconds on the way", async () => {
    const throughDate = new Date(V1).toISOString();
    expect(throughDate).toBe("2026-10-20T03:28:47.586Z");
    const result = await updatePost(db.client, id, { title: "New" }, throughDate);
    expect(result.status).toBe("conflict");
    expect(db.get(id)!.title).toBe("Hello");
  });

  it("reads the row once more only when the update changed nothing", async () => {
    await updatePost(db.client, id, { title: "New" }, V1);
    expect(db.calls.map((call) => call.op)).toEqual(["update"]);

    await updatePost(db.client, id, { title: "Again" }, V1);
    expect(db.calls.map((call) => call.op)).toEqual(["update", "update", "select"]);
  });
});

describe("updatePost: when nothing changed", () => {
  it("not_found for an id that is not there, with or without a version", async () => {
    expect(await updatePost(db.client, "nope", { title: "x" }, V1)).toEqual({
      status: "not_found",
    });
    expect(await updatePost(db.client, "nope", { is_published: true })).toEqual({
      status: "not_found",
    });
  });

  it("refused when the row is there with the same version, so the table policy said no", async () => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: true, content: "<p>Live</p>", updated_at: V1 });

    const result = await updatePost(reader.client, "p1", { content: "<p>Mine</p>" }, V1);

    expect(result).toEqual({ status: "refused" });
    expect(reader.get("p1")!.content).toBe("<p>Live</p>");
  });

  it("refused without a version too, and conflict when the policy shows another version", async () => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: true, updated_at: V1 });

    expect(await updatePost(reader.client, "p1", { is_published: false })).toEqual({
      status: "refused",
    });
    expect(
      await updatePost(reader.client, "p1", { is_published: false }, "2020-01-01T00:00:00+00:00"),
    ).toEqual({ status: "conflict", updatedAt: V1 });
  });

  it("slug_taken when another post has the slug, and the row is not changed", async () => {
    db.seed({ id: "p2", slug: "taken" });
    const result = await updatePost(db.client, id, { slug: "taken", title: "New" }, V1);
    expect(result).toEqual({ status: "slug_taken" });
    expect(db.get(id)).toMatchObject({ slug: "2026/10/20/hello", title: "Hello" });
  });

  it("keeping its own slug is not a clash", async () => {
    const result = await updatePost(db.client, id, { slug: "2026/10/20/hello" }, V1);
    expect(result.status).toBe("ok");
  });

  it("error with the database's message", async () => {
    db.failNextWrite({ message: "connection reset", code: "08006" });
    expect(await updatePost(db.client, id, { title: "New" }, V1)).toEqual({
      status: "error",
      message: "connection reset",
    });
    expect(db.get(id)!.title).toBe("Hello");
  });

  it("error when the client throws, and when the read after the update fails", async () => {
    const throwing = {
      from() {
        throw new Error("fetch failed");
      },
    } as unknown as SupabaseClient;
    expect(await updatePost(throwing, id, { title: "New" }, V1)).toEqual({
      status: "error",
      message: "fetch failed",
      connection: true,
    });

    // The update finds nothing, and then the read that tells the cases apart fails.
    db.failNextRead({ message: "read failed", code: "XX000" });
    expect(await updatePost(db.client, "nope", { title: "New" }, V1)).toEqual({
      status: "error",
      message: "read failed",
    });
  });

  it("an error with no code, or the network's own words, says that no answer came back", async () => {
    db.failNextWrite({ message: "<html>502 Bad Gateway</html>" });
    expect(await updatePost(db.client, id, { title: "New" }, V1)).toEqual({
      status: "error",
      message: "<html>502 Bad Gateway</html>",
      connection: true,
    });

    db.failNextWrite({ message: "TypeError: fetch failed", code: "ECONNRESET" });
    expect(await updatePost(db.client, id, { title: "New" }, V1)).toMatchObject({
      status: "error",
      connection: true,
    });

    // The database did answer: the write is known not to have happened.
    db.failNextWrite({ message: "value too long", code: "22001" });
    expect(await updatePost(db.client, id, { title: "New" }, V1)).toEqual({
      status: "error",
      message: "value too long",
    });
    expect(db.get(id)!.title).toBe("Hello");
  });

  it("a policy violation that the database reports as an error is refused", async () => {
    db.failNextWrite({ message: "new row violates row-level security policy", code: "42501" });
    expect(await updatePost(db.client, id, { title: "New" }, V1)).toEqual({ status: "refused" });
  });
});

describe("insertPost", () => {
  const draft = {
    slug: "2026/12/16/new-post",
    title: "New post",
    content: "<p>Body</p>",
    type: "article",
  };

  it("stores a draft with the caller as author, and returns the row the database wrote", async () => {
    const result = await insertPost(db.client, "user-7", draft);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.post).toMatchObject({
      slug: "2026/12/16/new-post",
      title: "New post",
      content: "<p>Body</p>",
      type: "article",
      is_published: false,
      author_id: "user-7",
    });
    expect(result.post.updated_at).toMatch(/\.\d{6}\+00:00$/);
    expect(db.get(result.post.id)).toMatchObject({ author_id: "user-7", is_published: false });
  });

  it("sends the fields that were given and no others", async () => {
    await insertPost(db.client, "user-7", { ...draft, tags: "aws, fcj", guide_order: 3 });
    const sent = db.calls.filter((call) => call.op === "insert").at(-1)!.payload!;
    expect(Object.keys(sent).sort()).toEqual([
      "author_id",
      "content",
      "guide_order",
      "is_published",
      "slug",
      "tags",
      "title",
      "type",
    ]);
  });

  it("does not name format for a normal post, and names it for an HTML post", async () => {
    const sent = () => Object.keys(db.calls.filter((call) => call.op === "insert").at(-1)!.payload!);
    await insertPost(db.client, "u", draft);
    expect(sent()).not.toContain("format");

    await insertPost(db.client, "u", { ...draft, slug: "html-one", format: "html" });
    expect(sent()).toContain("format");
  });

  it("works for a normal post when the column is missing, and is an error for an HTML one", async () => {
    const old = createFakeBlogs({ missing: ["format"] });
    expect((await insertPost(old.client, "u", draft)).status).toBe("ok");
    expect((await insertPost(old.client, "u", { ...draft, slug: "h", format: "html" })).status).toBe(
      "error",
    );
    expect(old.rows).toHaveLength(1);
  });

  it("is a draft whatever the caller passes at runtime", async () => {
    const sneaky = { ...draft, is_published: true, author_id: "someone-else", id: "chosen" };
    const result = await insertPost(db.client, "user-7", sneaky);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") return;
    expect(result.post).toMatchObject({ is_published: false, author_id: "user-7" });
    expect(result.post.id).not.toBe("chosen");
  });

  it("a slug that is taken is slug_taken, and nothing is stored", async () => {
    const before = db.rows.length;
    expect(await insertPost(db.client, "u", { ...draft, slug: "2026/10/20/hello" })).toEqual({
      status: "slug_taken",
    });
    expect(db.rows).toHaveLength(before);
  });

  it("a slug that a post in the trash holds is taken too", async () => {
    db.seed({ id: "gone", slug: "in-the-trash", deleted_at: "2026-12-01T00:00:00.000000+00:00" });
    expect(await insertPost(db.client, "u", { ...draft, slug: "in-the-trash" })).toEqual({
      status: "slug_taken",
    });
  });

  it("is refused, not ok, when the table policy hides the new row", async () => {
    const other = createFakeBlogs({ admin: false });
    expect(await insertPost(other.client, "u", draft)).toEqual({ status: "refused" });
    expect(other.rows).toHaveLength(0);
  });

  it("publishes at once only when the caller asks with the option, never through the post", async () => {
    const asked = await insertPost(db.client, "user-7", draft, { publish: true });
    expect(asked.status === "ok" && asked.post).toMatchObject({
      is_published: true,
      author_id: "user-7",
    });

    const notAsked = await insertPost(db.client, "user-7", { ...draft, slug: "another" });
    expect(notAsked.status === "ok" && notAsked.post.is_published).toBe(false);

    const sneaky = { ...draft, slug: "sneaky", is_published: true };
    const viaPost = await insertPost(db.client, "user-7", sneaky, {});
    expect(viaPost.status === "ok" && viaPost.post.is_published).toBe(false);
  });

  it("is error with the database's message, and connection when no answer came back", async () => {
    db.failNextWrite({ message: "value too long", code: "22001" });
    expect(await insertPost(db.client, "u", draft)).toEqual({
      status: "error",
      message: "value too long",
    });

    db.failNextWrite({ message: "TypeError: fetch failed" });
    expect(await insertPost(db.client, "u", draft)).toEqual({
      status: "error",
      message: "TypeError: fetch failed",
      connection: true,
    });

    const throwing = {
      from() {
        throw new Error("fetch failed");
      },
    } as unknown as SupabaseClient;
    expect(await insertPost(throwing, "u", draft)).toEqual({
      status: "error",
      message: "fetch failed",
      connection: true,
    });
    expect(db.rows).toHaveLength(1);
  });
});

describe("deletePost", () => {
  it("ok with the row that went, and the row is gone", async () => {
    const result = await deletePost(db.client, id);
    expect(result.status === "ok" && result.post).toMatchObject({ id: "p1", title: "Hello" });
    expect(db.get(id)).toBeUndefined();
    expect(db.calls.map((call) => call.op)).toEqual(["delete"]);
  });

  it("not_found for an id that is not there, and no other row goes", async () => {
    expect(await deletePost(db.client, "nope")).toEqual({ status: "not_found" });
    expect(db.rows).toHaveLength(1);
  });

  it("refused when the post is there and the table policy changed nothing", async () => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: true, updated_at: V1 });

    expect(await deletePost(reader.client, "p1")).toEqual({ status: "refused" });
    expect(reader.get("p1")).toBeDefined();

    // A post the reader cannot see is, to the reader, not there.
    reader.seed({ id: "p2", is_published: false });
    expect(await deletePost(reader.client, "p2")).toEqual({ status: "not_found" });
    expect(reader.get("p2")).toBeDefined();
  });

  it("error with the database's message, and connection when no answer came back", async () => {
    db.failNextWrite({ message: "update or delete violates foreign key", code: "23503" });
    expect(await deletePost(db.client, id)).toEqual({
      status: "error",
      message: "update or delete violates foreign key",
    });

    db.failNextWrite({ message: "<html>502 Bad Gateway</html>" });
    expect(await deletePost(db.client, id)).toMatchObject({ status: "error", connection: true });

    const throwing = {
      from() {
        throw new Error("fetch failed");
      },
    } as unknown as SupabaseClient;
    expect(await deletePost(throwing, id)).toEqual({
      status: "error",
      message: "fetch failed",
      connection: true,
    });
    expect(db.get(id)).toBeDefined();
  });
});
