// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPostsWithPrivateNotes,
  getPublishedHtmlContent,
  getPublishedSupabasePostBySlug,
  getPublishedSupabasePosts,
  getSupabasePostBySlug,
  getSupabasePosts,
} from "@/lib/posts";
import { createFakeBlogs, type FakeBlogs } from "@/tests/helpers/fake-blogs";

const state = vi.hoisted(() => ({ db: null as unknown }));
const client = () => (state.db as FakeBlogs).client;

vi.mock("@/lib/markdown", () => ({ getAllBlogs: async () => [] }));
vi.mock("@/lib/supabase-public", () => ({
  supabasePublic: { from: (table: string) => client().from(table) },
}));
vi.mock("@/lib/supabase-server", () => ({
  createSupabaseServerClient: async () => client(),
}));

const OPTIONAL = ["type", "tags", "guide_section", "guide_order", "format"];
const NOTE = '<aside data-private-note><p>secret</p></aside>';
const HTML = `\uFEFF<!doctype html>\r\n<html><body>Xin chào ${NOTE}</body></html>`;

let db: FakeBlogs;

function seed(missing: string[] = []) {
  db = createFakeBlogs({ missing });
  state.db = db;
  db.seed({
    id: "live",
    slug: "live",
    title: "Live",
    content: `<p>Body</p>${NOTE}`,
    is_published: true,
    updated_at: "2026-12-02T00:00:00.000000+00:00",
    created_at: "2026-12-02T00:00:00.000000+00:00",
  });
  db.seed({
    id: "draft",
    slug: "draft",
    title: "Draft",
    content: "<p>Draft</p>",
    updated_at: "2026-12-01T00:00:00.000000+00:00",
    created_at: "2026-12-01T00:00:00.000000+00:00",
  });
  db.seed({
    id: "gone",
    slug: "gone",
    title: "Gone",
    content: "<p>Gone</p>",
    is_published: true,
    deleted_at: "2026-12-03T00:00:00.000000+00:00",
  });
}

function seedHtml() {
  db.seed({ id: "h", slug: "h", format: "html", content: HTML, is_published: true });
}

beforeEach(() => seed());

describe("the lists when columns are missing", () => {
  const summary = async () => ({
    published: (await getPublishedSupabasePosts()).map((p) => [p.id, p.title, p.type]),
    active: (await getSupabasePosts()).map((p) => [p.id, p.title, p.type]),
    trash: (await getSupabasePosts("trash")).map((p) => [p.id, p.title, p.type]),
  });

  it.each([
    ["format", ["format"]],
    ["every optional column", OPTIONAL],
  ])("returns the same posts with %s missing", async (_name, missing) => {
    const all = await summary();
    expect(all.published.map((p) => p[0])).toEqual(["live"]);
    expect(all.active.map((p) => p[0])).toEqual(["live", "draft"]);
    expect(all.trash.map((p) => p[0])).toEqual(["gone"]);

    seed(missing);
    expect(await summary()).toEqual(all);
    for (const post of await getSupabasePosts()) expect(post.format).toBe("normal");
  });

  it("says the format of each post", async () => {
    seedHtml();
    const posts = await getPublishedSupabasePosts();
    expect(Object.fromEntries(posts.map((p) => [p.id, p.format]))).toEqual({
      live: "normal",
      h: "html",
    });
  });
});

describe("a single post", () => {
  it("returns an HTML post byte for byte, private note and all", async () => {
    seedHtml();
    const post = await getPublishedSupabasePostBySlug("h");
    expect(post?.format).toBe("html");
    expect(post?.content).toBe(HTML);
    expect((await getSupabasePostBySlug("h"))?.content).toBe(HTML);
  });

  it("still cuts the private notes of a normal post", async () => {
    const post = await getPublishedSupabasePostBySlug("live");
    expect(post?.format).toBe("normal");
    expect(post?.content).toBe("<p>Body</p>");
  });

  it("is normal when the column is missing", async () => {
    seed(["format"]);
    expect((await getPublishedSupabasePostBySlug("live"))?.format).toBe("normal");
  });
});

describe("getPublishedHtmlContent", () => {
  it("returns the exact content of a live HTML post", async () => {
    seedHtml();
    expect(await getPublishedHtmlContent("h")).toBe(HTML);
  });

  it("returns an empty string for an empty one, whether stored as '' or null", async () => {
    db.seed({ id: "e", slug: "e", format: "html", content: "", is_published: true });
    db.seed({ id: "n", slug: "n", format: "html", content: null, is_published: true });
    expect(await getPublishedHtmlContent("e")).toBe("");
    expect(await getPublishedHtmlContent("n")).toBe("");
  });

  it("returns null for a normal, draft, trashed and unknown post", async () => {
    db.seed({ id: "hd", slug: "hd", format: "html", content: "x" });
    db.seed({
      id: "ht",
      slug: "ht",
      format: "html",
      content: "x",
      is_published: true,
      deleted_at: "2026-12-03T00:00:00.000000+00:00",
    });
    for (const slug of ["live", "hd", "ht", "nope"]) {
      expect(await getPublishedHtmlContent(slug)).toBeNull();
    }
  });

  it("returns null for every post when the column is missing", async () => {
    seed(["format"]);
    for (const slug of ["live", "draft", "gone", "nope"]) {
      expect(await getPublishedHtmlContent(slug)).toBeNull();
    }
  });

  it("throws when the database fails", async () => {
    db.failNextRead({ message: "connection reset", code: "08006" });
    await expect(getPublishedHtmlContent("live")).rejects.toThrow("connection reset");
  });
});

describe("getPostsWithPrivateNotes", () => {
  it("leaves HTML posts out", async () => {
    seedHtml();
    expect((await getPostsWithPrivateNotes()).map((p) => p.id)).toEqual(["live"]);
  });

  it("works with the column missing", async () => {
    seed(["format"]);
    expect((await getPostsWithPrivateNotes()).map((p) => p.id)).toEqual(["live"]);
  });
});
