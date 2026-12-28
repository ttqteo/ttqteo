// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HTML_POST_MAX_BYTES } from "@/lib/html-post";
import { createFakeBlogs, type FakeBlogs } from "@/tests/helpers/fake-blogs";

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  user: null as { id: string; email: string } | null,
  admin: true,
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase-server", () => ({
  createSupabaseServerClient: async () => mocks.client,
  getUser: async () => mocks.user,
  isAdmin: async () => mocks.admin,
}));

import { POST } from "@/app/api/posts/route";
import { DELETE, PUT } from "@/app/api/posts/[id]/route";

// The version the database wrote for the seeded post, with microseconds.
const V1 = "2026-10-20T03:28:47.586552+00:00";

let db: FakeBlogs;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T08:00:00.000Z"));
  db = createFakeBlogs();
  db.seed({
    id: "p1",
    slug: "2026/10/20/hello",
    title: "Hello",
    description: "About hello",
    content: "<p>Hello body</p>",
    tags: "a",
    is_published: false,
    updated_at: V1,
  });
  mocks.client = db.client;
  mocks.user = { id: "u1", email: "admin@example.test" };
  mocks.admin = true;
  mocks.revalidatePath.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const put = (body: unknown, id = "p1") =>
  PUT(
    new NextRequest(`http://localhost/api/posts/${id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const post = (body: unknown) =>
  POST(
    new NextRequest("http://localhost/api/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const del = (id = "p1", permanent = false) =>
  DELETE(
    new NextRequest(`http://localhost/api/posts/${id}${permanent ? "?permanent=true" : ""}`, {
      method: "DELETE",
    }),
    { params: Promise.resolve({ id }) },
  );

const refreshed = () => mocks.revalidatePath.mock.calls;
const lastUpdate = () => db.calls.filter((call) => call.op === "update").at(-1);

describe("PUT /api/posts/[id]: writes only what the body has", () => {
  it.each([
    ["publish", { is_published: true }],
    ["unpublish", { is_published: false }],
    ["restore", { deleted_at: null }],
  ])("%s from the list keeps the content", async (_name, body) => {
    db.rows[0].deleted_at = "2026-12-01T00:00:00.000000+00:00";

    const res = await put(body);

    expect(res.status).toBe(200);
    const row = await res.json();
    expect(row.content).toBe("<p>Hello body</p>");
    expect(row).toMatchObject({ title: "Hello", description: "About hello", tags: "a" });
    expect(db.get("p1")).toMatchObject({
      content: "<p>Hello body</p>",
      title: "Hello",
      description: "About hello",
      slug: "2026/10/20/hello",
    });
    expect(Object.keys(lastUpdate()!.payload!).sort()).toEqual([
      ...Object.keys(body),
      "updated_at",
    ].sort());
  });

  it("an empty content still clears the content, and a missing content leaves it alone", async () => {
    await put({ title: "Renamed", expected_updated_at: V1 });
    expect(db.get("p1")).toMatchObject({ title: "Renamed", content: "<p>Hello body</p>" });
    expect(Object.keys(lastUpdate()!.payload!)).not.toContain("content");

    const next = db.get("p1")!.updated_at as string;
    const res = await put({ content: "", expected_updated_at: next });
    expect(res.status).toBe(200);
    expect(db.get("p1")!.content).toBeNull();
  });

  it("writes the text of a full editor save and ignores the fields it does not own", async () => {
    const res = await put({
      id: "someone-else",
      created_at: "2000-01-01T00:00:00Z",
      views: 99,
      title: "New title",
      slug: "2026/12/16/new",
      description: "New description",
      content: "<p>New body</p>",
      is_published: false,
      type: "guide",
      tags: "series, x",
      guide_section: "intro",
      guide_order: 3,
      expected_updated_at: V1,
    });

    expect(res.status).toBe(200);
    expect(db.get("p1")).toMatchObject({
      id: "p1",
      title: "New title",
      slug: "2026/12/16/new",
      description: "New description",
      content: "<p>New body</p>",
      type: "guide",
      tags: "series, x",
      guide_section: "intro",
      guide_order: 3,
      views: 0,
    });
    expect(Object.keys(lastUpdate()!.payload!)).not.toContain("expected_updated_at");
    expect(Object.keys(lastUpdate()!.payload!)).not.toContain("views");
  });

  it("does not retry with fewer columns when a column is missing", async () => {
    db.failNextWrite({ message: 'column "guide_section" of relation "blogs" does not exist' });

    const res = await put({ guide_section: "intro", title: "New", expected_updated_at: V1 });

    expect(res.status).toBe(500);
    expect(db.calls.filter((call) => call.op === "update")).toHaveLength(1);
    expect(db.get("p1")!.title).toBe("Hello");
  });

  it("answers 400 for a body that is not JSON, not an object, empty, or has a wrong type", async () => {
    expect((await put("{nope")).status).toBe(400);
    expect((await put("[]")).status).toBe(400);
    expect((await put({})).status).toBe(400);
    expect((await put({ views: 1, expected_updated_at: V1 })).status).toBe(400);
    expect((await put({ is_published: "yes" })).status).toBe(400);
    expect((await put({ title: 5, expected_updated_at: V1 })).status).toBe(400);
    expect(db.calls.filter((call) => call.op === "update")).toHaveLength(0);
  });
});

describe("PUT /api/posts/[id]: the version", () => {
  it("an old version changes nothing and answers 409 with the current version", async () => {
    await put({ content: "<p>Claude</p>", expected_updated_at: V1 });
    const stored = { ...db.get("p1") };
    mocks.revalidatePath.mockClear();
    vi.setSystemTime(new Date("2026-12-16T09:00:00.000Z"));

    const res = await put({ content: "<p>Old tab</p>", expected_updated_at: V1 });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: expect.stringContaining("tải lại"),
      code: "changed_elsewhere",
      updated_at: stored.updated_at,
    });
    expect(db.get("p1")).toEqual(stored);
    expect(refreshed()).toHaveLength(0);
  });

  it("the current version writes, and the version it returns works for the next write", async () => {
    const first = await put({ title: "One", expected_updated_at: V1 });
    expect(first.status).toBe(200);
    const v2 = (await first.json()).updated_at as string;
    expect(v2).not.toBe(V1);

    vi.setSystemTime(new Date("2026-12-16T08:00:07.000Z"));
    const second = await put({ title: "Two", expected_updated_at: v2 });

    expect(second.status).toBe(200);
    expect(db.get("p1")!.title).toBe("Two");
    expect((await second.json()).updated_at).not.toBe(v2);
  });

  it("gives the microsecond string to the filter unchanged", async () => {
    await put({ title: "One", expected_updated_at: V1 });
    expect(lastUpdate()!.filters).toContainEqual({
      column: "updated_at",
      op: "eq",
      value: V1,
    });
  });

  it.each([
    ["title", "New"],
    ["slug", "new-slug"],
    ["description", "New"],
    ["content", "<p>New</p>"],
    ["tags", "x"],
    ["type", "guide"],
    ["guide_section", "intro"],
    ["guide_order", 2],
  ])("%s without a version answers 409 version_required and changes nothing", async (field, value) => {
    const before = { ...db.get("p1") };

    const res = await put({ [field]: value });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe("version_required");
    expect(body.error).toMatch(/tải lại/);
    expect(body).not.toHaveProperty("updated_at");
    expect(db.get("p1")).toEqual(before);
    expect(db.calls.filter((call) => call.op === "update")).toHaveLength(0);
    expect(refreshed()).toHaveLength(0);
  });

  it("a version that is empty or not a string counts as missing for text fields", async () => {
    expect((await put({ title: "x", expected_updated_at: "" })).status).toBe(409);
    expect((await put({ title: "x", expected_updated_at: null })).status).toBe(409);
    expect((await put({ title: "x", expected_updated_at: 5 })).status).toBe(409);
    expect(db.get("p1")!.title).toBe("Hello");
  });

  it("is_published and deleted_at alone need no version, and use one when it is sent", async () => {
    expect((await put({ is_published: true })).status).toBe(200);
    expect((await put({ deleted_at: null })).status).toBe(200);
    expect(lastUpdate()!.filters).toEqual([{ column: "id", op: "eq", value: "p1" }]);

    const stale = await put({ is_published: false, expected_updated_at: V1 });
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("changed_elsewhere");
    expect(db.get("p1")!.is_published).toBe(true);
  });
});

describe("PUT /api/posts/[id]: failures are never a 200", () => {
  it("a post that is not there is 404", async () => {
    const res = await put({ title: "x", expected_updated_at: V1 }, "nope");
    expect(res.status).toBe(404);
    expect(refreshed()).toHaveLength(0);
  });

  it("an update the table policy hides is 403", async () => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: true, content: "<p>Live</p>", updated_at: V1 });
    mocks.client = reader.client;

    const res = await put({ content: "<p>Mine</p>", expected_updated_at: V1 });

    expect(res.status).toBe(403);
    expect(reader.get("p1")!.content).toBe("<p>Live</p>");
    expect(refreshed()).toHaveLength(0);
  });

  it("a slug that another post has is 400 slug_taken", async () => {
    db.seed({ id: "p2", slug: "taken" });
    const res = await put({ slug: "taken", expected_updated_at: V1 });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("slug_taken");
    expect(db.get("p1")!.slug).toBe("2026/10/20/hello");
    expect(refreshed()).toHaveLength(0);
  });

  it("a database error is 500 with its message", async () => {
    db.failNextWrite({ message: "connection reset" });
    const res = await put({ title: "x", expected_updated_at: V1 });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("connection reset");
    expect(refreshed()).toHaveLength(0);
  });

  it("nobody logged in is 401 and a user who is not the admin is 403, with no query", async () => {
    mocks.user = null;
    expect((await put({ is_published: true })).status).toBe(401);
    mocks.user = { id: "u2", email: "other@example.test" };
    mocks.admin = false;
    expect((await put({ is_published: true })).status).toBe(403);
    expect(db.calls).toHaveLength(0);
  });
});

describe("pages readers see are refreshed after a write that changes them", () => {
  it("a draft save without is_published refreshes nothing", async () => {
    const res = await put({ title: "Draft edit", content: "<p>x</p>", expected_updated_at: V1 });
    expect(res.status).toBe(200);
    expect(refreshed()).toHaveLength(0);
  });

  it("a save of a live post refreshes the whole site", async () => {
    db.rows[0].is_published = true;
    await put({ content: "<p>x</p>", expected_updated_at: V1 });
    expect(refreshed()).toEqual([["/", "layout"]]);
  });

  it.each([
    ["publish", { is_published: true }],
    ["unpublish", { is_published: false }],
    ["restore", { deleted_at: null }],
    ["trash through PUT", { deleted_at: "2026-12-16T08:00:00.000Z" }],
  ])("%s refreshes", async (_name, body) => {
    const res = await put(body);
    expect(res.status).toBe(200);
    expect(refreshed()).toEqual([["/", "layout"]]);
  });

  it("a post that was published and is now in the trash does not refresh on a text save", async () => {
    db.rows[0].is_published = true;
    db.rows[0].deleted_at = "2026-12-01T00:00:00.000000+00:00";
    await put({ title: "x", expected_updated_at: V1 });
    expect(refreshed()).toHaveLength(0);
  });

  it("a new draft refreshes nothing", async () => {
    const res = await post({ title: "New", slug: "new", content: "<p>x</p>", is_published: false });
    expect(res.status).toBe(200);
    expect(refreshed()).toHaveLength(0);
  });

  it("a new post that is published at once refreshes", async () => {
    const res = await post({ title: "New", slug: "new", content: "<p>x</p>", is_published: true });
    expect(res.status).toBe(200);
    const row = await res.json();
    expect(row).toMatchObject({ title: "New", is_published: true, author_id: "u1" });
    expect(typeof row.updated_at).toBe("string");
    expect(refreshed()).toEqual([["/", "layout"]]);
  });

  it("a new post that fails to save refreshes nothing", async () => {
    db.failNextWrite({ message: "connection reset" });
    const res = await post({ title: "New", slug: "new", is_published: true });
    expect(res.status).toBe(500);
    expect(refreshed()).toHaveLength(0);
  });

  it("a delete refreshes, the soft one and the permanent one", async () => {
    expect((await del("p1")).status).toBe(200);
    expect(db.get("p1")!.deleted_at).not.toBeNull();
    expect(refreshed()).toEqual([["/", "layout"]]);

    mocks.revalidatePath.mockClear();
    expect((await del("p1", true)).status).toBe(200);
    expect(db.get("p1")).toBeUndefined();
    expect(refreshed()).toEqual([["/", "layout"]]);
  });

  it("a delete that fails refreshes nothing", async () => {
    db.failNextWrite({ message: "connection reset" });
    const res = await del("p1");
    expect(res.status).toBe(500);
    expect(refreshed()).toHaveLength(0);
  });
});

describe("DELETE /api/posts/[id]: success only when a row changed", () => {
  it.each([
    ["soft", false],
    ["permanent", true],
  ])("the %s delete answers { success: true } for a row that changed", async (_name, permanent) => {
    const res = await del("p1", permanent);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(refreshed()).toEqual([["/", "layout"]]);
  });

  it.each([
    ["soft", false],
    ["permanent", true],
  ])("the %s delete of an id with no post is 404 and refreshes nothing", async (_name, permanent) => {
    const res = await del("nope", permanent);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(db.get("p1")).toBeDefined();
    expect(db.get("p1")!.deleted_at).toBeNull();
    expect(refreshed()).toHaveLength(0);
  });

  it.each([
    ["soft", false],
    ["permanent", true],
  ])("the %s delete of a post the table policy hides is 403 and refreshes nothing", async (_name, permanent) => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: true, updated_at: V1 });
    mocks.client = reader.client;

    const res = await del("p1", permanent);

    expect(res.status).toBe(403);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(reader.get("p1")).toMatchObject({ deleted_at: null, updated_at: V1 });
    expect(refreshed()).toHaveLength(0);
  });

  it.each([
    ["soft", false],
    ["permanent", true],
  ])("the %s delete of a post the reader cannot see is 404, as it is not there to the reader", async (_name, permanent) => {
    const reader = createFakeBlogs({ admin: false });
    reader.seed({ id: "p1", is_published: false });
    mocks.client = reader.client;

    expect((await del("p1", permanent)).status).toBe(404);
    expect(refreshed()).toHaveLength(0);
  });

  it.each([
    ["soft", false],
    ["permanent", true],
  ])("the %s delete answers 500 with the database's message on an error", async (_name, permanent) => {
    db.failNextWrite({ message: "connection reset" });
    const res = await del("p1", permanent);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("connection reset");
    expect(db.get("p1")).toBeDefined();
    expect(refreshed()).toHaveLength(0);
  });

  it("the soft delete stamps deleted_at and keeps the text", async () => {
    await del("p1");
    expect(db.get("p1")).toMatchObject({ content: "<p>Hello body</p>", title: "Hello" });
    expect(db.get("p1")!.deleted_at).toBe("2026-12-16T08:00:00.000000+00:00");
  });
});

describe("POST /api/posts: one insert, and never a success for a post that was not stored", () => {
  const inserts = () => db.calls.filter((call) => call.op === "insert");

  it("a good post returns the row, with the caller as its author", async () => {
    const res = await post({
      title: "New",
      slug: "2026/12/16/new",
      description: "About new",
      content: "<p>x</p>",
      is_published: false,
      type: "guide",
      tags: "a, b",
      guide_section: "intro",
      guide_order: 2,
    });

    expect(res.status).toBe(200);
    const row = await res.json();
    expect(row).toMatchObject({
      title: "New",
      slug: "2026/12/16/new",
      description: "About new",
      content: "<p>x</p>",
      is_published: false,
      type: "guide",
      tags: "a, b",
      guide_section: "intro",
      guide_order: 2,
      author_id: "u1",
    });
    expect(typeof row.id).toBe("string");
    expect(typeof row.updated_at).toBe("string");
    expect(db.get(row.id)).toMatchObject({ author_id: "u1" });
    expect(inserts()).toHaveLength(1);
  });

  it("sends the columns the body has, and fills in only the content and the type", async () => {
    await post({ title: "New", slug: "new" });
    expect(Object.keys(inserts()[0].payload!).sort()).toEqual([
      "author_id",
      "content",
      "is_published",
      "slug",
      "title",
      "type",
    ]);
    expect(inserts()[0].payload).toMatchObject({ content: "", type: "article", is_published: false });
  });

  it("the author is the caller, whatever the body says", async () => {
    const res = await post({ title: "New", slug: "new", author_id: "someone-else", id: "chosen" });
    const row = await res.json();
    expect(row.author_id).toBe("u1");
    expect(row.id).not.toBe("chosen");
  });

  it("an insert that fails on a column is 500, makes exactly one insert, and refreshes nothing", async () => {
    db.failNextWrite({
      code: "PGRST204",
      message: "Could not find the 'guide_section' column of 'blogs' in the schema cache",
    });

    const res = await post({
      title: "New",
      slug: "new",
      is_published: true,
      tags: "a",
      guide_section: "intro",
      guide_order: 1,
    });

    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("guide_section");
    expect(inserts()).toHaveLength(1);
    expect(db.rows).toHaveLength(1);
    expect(refreshed()).toHaveLength(0);
  });

  it.each(["tags", "type", "other"])("does not retry with fewer columns when the column %s is named", async (column) => {
    db.failNextWrite({
      code: "42703",
      message: `column "${column}" of relation "blogs" does not exist`,
    });
    const res = await post({ title: "New", slug: "new", tags: "a", type: "guide" });
    expect(res.status).toBe(500);
    expect(inserts()).toHaveLength(1);
    expect(db.rows).toHaveLength(1);
  });

  it("a slug that is taken is 400 slug_taken with the same message as PUT, and refreshes nothing", async () => {
    db.seed({ id: "p2", slug: "taken" });
    const putBody = await (await put({ slug: "taken", expected_updated_at: V1 })).json();
    expect(putBody.code).toBe("slug_taken");

    const res = await post({ title: "New", slug: "taken", is_published: true });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe("slug_taken");
    expect(body).toEqual(putBody);
    expect(inserts()).toHaveLength(1);
    expect(db.rows).toHaveLength(2);
    expect(refreshed()).toHaveLength(0);
  });

  it("an insert the table policy hides is 403 and refreshes nothing", async () => {
    const reader = createFakeBlogs({ admin: false });
    mocks.client = reader.client;

    const res = await post({ title: "New", slug: "new", is_published: true });

    expect(res.status).toBe(403);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(reader.rows).toHaveLength(0);
    expect(refreshed()).toHaveLength(0);
  });

  it("a database error is 500 with its message", async () => {
    db.failNextWrite({ message: "value too long", code: "22001" });
    const res = await post({ title: "New", slug: "new" });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("value too long");
  });

  it("a write that no answer came back for is 500, not a timeout answer, and is not cut by a timer", async () => {
    db.failNextWrite({ message: "TypeError: fetch failed" });
    const res = await post({ title: "New", slug: "new" });
    expect(res.status).toBe(500);
    expect(inserts()).toHaveLength(1);
  });

  it("a title or slug that is missing is 400 with no query", async () => {
    expect((await post({ slug: "new" })).status).toBe(400);
    expect((await post({ title: "New" })).status).toBe(400);
    expect(db.calls).toHaveLength(0);
  });

  it.each([
    ["is not JSON", "{not json"],
    ["is empty", ""],
    ["is a JSON array", '[{"title":"New","slug":"new"}]'],
    ["is a JSON string", '"New"'],
    ["is a JSON number", "7"],
    ["is null", "null"],
  ])("a body that %s is 400 with an error, as PUT answers, and makes no query", async (_name, raw) => {
    const res = await post(raw);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toEqual(expect.any(String));
    expect(db.calls).toHaveLength(0);
    expect(db.rows).toHaveLength(1);
    expect(refreshed()).toHaveLength(0);
    // The same words as PUT, for the same cause.
    const sameAsPut = await put(raw);
    expect(sameAsPut.status).toBe(400);
    expect(await sameAsPut.json()).toEqual(body);
  });

  it("nobody logged in is 401 and a user who is not the admin is 403, with no query", async () => {
    mocks.user = null;
    expect((await post({ title: "New", slug: "new" })).status).toBe(401);
    mocks.user = { id: "u2", email: "other@example.test" };
    mocks.admin = false;
    expect((await post({ title: "New", slug: "new" })).status).toBe(403);
    expect(db.calls).toHaveLength(0);
  });
});

const bigHtml = `<p>${"x".repeat(HTML_POST_MAX_BYTES)}</p>`;
// Two bytes a letter: under the limit in characters, over it in UTF-8.
const bigUtf8 = "é".repeat(HTML_POST_MAX_BYTES / 2 + 1);

describe("POST /api/posts: an HTML post", () => {
  const inserts = () => db.calls.filter((call) => call.op === "insert");

  it("creates an HTML post of type article, and keeps the page as sent", async () => {
    const page = "<!doctype html>\r\n<title>x</title><script>let a = 1</script>";
    const res = await post({ title: "Page", slug: "page", content: page, format: "html" });

    expect(res.status).toBe(200);
    const row = await res.json();
    expect(row).toMatchObject({ format: "html", type: "article", content: page, is_published: false });
  });

  it("does not name the column for a normal post", async () => {
    await post({ title: "New", slug: "new", format: "normal" });
    expect(Object.keys(inserts()[0].payload!)).not.toContain("format");
  });

  it.each([["other"], [""], [null], [1]])("format %j is 400 with an error and no query", async (format) => {
    const res = await post({ title: "New", slug: "new", format });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(db.calls).toHaveLength(0);
  });

  it("creates an HTML post that is a chapter of a series", async () => {
    const res = await post({ title: "New", slug: "new", format: "html", type: "guide", tags: "java-core" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ format: "html", type: "guide", tags: "java-core" });
  });

  it.each([
    ["ascii", bigHtml],
    ["two-byte", bigUtf8],
  ])("a page over the limit (%s) is 413 too_large and says the size and the image button", async (_name, content) => {
    const res = await post({ title: "New", slug: "new", format: "html", content });

    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.code).toBe("too_large");
    expect(body.error).toMatch(/2\.01 MB/);
    expect(body.error).toMatch(/nút ảnh/);
    expect(db.calls).toHaveLength(0);
  });

  it("a page at the limit is accepted", async () => {
    const res = await post({
      title: "New",
      slug: "new",
      format: "html",
      content: "x".repeat(HTML_POST_MAX_BYTES),
    });
    expect(res.status).toBe(200);
  });

  it("a normal post over the limit is still accepted", async () => {
    const res = await post({ title: "New", slug: "new", content: bigHtml });
    expect(res.status).toBe(200);
  });
});

describe("PUT /api/posts/[id]: an HTML post", () => {
  const reads = () => db.calls.filter((call) => call.op === "select");
  const updates = () => db.calls.filter((call) => call.op === "update");

  beforeEach(() => {
    db.rows[0].format = "html";
  });

  it("a format in the body changes the other fields and not the format", async () => {
    const res = await put({ title: "Renamed", format: "normal", expected_updated_at: V1 });
    expect(res.status).toBe(200);
    expect(db.get("p1")).toMatchObject({ title: "Renamed", format: "html" });
    expect(Object.keys(lastUpdate()!.payload!)).not.toContain("format");
  });

  it("a normal post is not turned into HTML either", async () => {
    db.rows[0].format = "normal";
    await put({ title: "Renamed", format: "html", expected_updated_at: V1 });
    expect(db.get("p1")).toMatchObject({ title: "Renamed", format: "normal" });
  });

  it("becomes a chapter of a series in one statement, with no read first", async () => {
    const res = await put({ type: "guide", tags: "java-core", expected_updated_at: V1 });
    expect(res.status).toBe(200);
    expect(db.get("p1")).toMatchObject({ format: "html", type: "guide", tags: "java-core" });
    expect(reads()).toHaveLength(0);
    expect(updates()).toHaveLength(1);
  });

  it("content over the limit is 413 too_large and writes nothing", async () => {
    const res = await put({ content: bigHtml, expected_updated_at: V1 });
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.code).toBe("too_large");
    expect(body.error).toMatch(/nút ảnh/);
    expect(updates()).toHaveLength(0);
    expect(db.get("p1")!.content).toBe("<p>Hello body</p>");
  });

  it("an ordinary save is one statement, with no read first", async () => {
    await put({ content: "<p>x</p>", type: "article", expected_updated_at: V1 });
    expect(reads()).toHaveLength(0);
    expect(updates()).toHaveLength(1);
  });

  it("a normal post over the limit, or made a guide, is still saved", async () => {
    db.rows[0].format = "normal";
    const res = await put({ content: bigHtml, type: "guide", expected_updated_at: V1 });
    expect(res.status).toBe(200);
    expect(db.get("p1")!.content).toBe(bigHtml);
  });

  it("a post that is not there is still 404", async () => {
    const res = await put({ content: bigHtml, expected_updated_at: V1 }, "nope");
    expect(res.status).toBe(404);
  });

  it("a read that fails writes nothing", async () => {
    db.failNextRead({ message: "connection reset", code: "XX000" });
    const res = await put({ content: bigHtml, expected_updated_at: V1 });
    expect(res.status).toBe(500);
    expect(updates()).toHaveLength(0);
  });
});

describe("a database without the format column", () => {
  beforeEach(() => {
    db = createFakeBlogs({ missing: ["format"] });
    db.seed({ id: "p1", slug: "hello", content: "<p>x</p>", updated_at: V1 });
    mocks.client = db.client;
  });

  it("creates and saves a normal post", async () => {
    expect((await post({ title: "New", slug: "new", content: "<p>y</p>" })).status).toBe(200);
    expect((await put({ content: "<p>z</p>", type: "article", expected_updated_at: V1 })).status).toBe(200);
  });

  it("saves a normal post that needs the read", async () => {
    const res = await put({ type: "guide", content: bigHtml, expected_updated_at: V1 });
    expect(res.status).toBe(200);
  });
});
