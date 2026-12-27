// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HTML_PAGE_HEADERS } from "@/lib/html-post";
import { createFakeBlogs, type FakeBlogs } from "@/tests/helpers/fake-blogs";

const mocks = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase-public", () => ({
  supabasePublic: {
    from: (table: string) => (mocks.client as { from: (t: string) => unknown }).from(table),
  },
}));

import { GET } from "@/app/raw/[...slug]/route";

let db: FakeBlogs;

beforeEach(() => {
  db = createFakeBlogs();
  mocks.client = db.client;
});

const get = (...slug: string[]) =>
  GET(new Request(`http://site.test/raw/${slug.join("/")}`), {
    params: Promise.resolve({ slug }),
  });

function expectPageHeaders(res: Response) {
  for (const [name, value] of Object.entries(HTML_PAGE_HEADERS)) {
    expect(res.headers.get(name), name).toBe(value);
  }
  expect(res.headers.get("Content-Security-Policy")).not.toContain("allow-same-origin");
}

describe("GET /raw/<slug>", () => {
  it("answers the stored text byte for byte", async () => {
    // A BOM, CRLF line breaks, Vietnamese letters and no final newline.
    const content = '\uFEFF<!doctype html>\r\n<meta charset="utf-8">\r\n<h1>Vòng hash nhất quán</h1>';
    db.seed({ slug: "2026/12/27/hash", format: "html", is_published: true, content });

    const res = await get("2026", "12", "27", "hash");

    expect(res.status).toBe(200);
    expectPageHeaders(res);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes)).toEqual(Array.from(new TextEncoder().encode(content)));
  });

  it("decodes the address", async () => {
    db.seed({ slug: "bài viết", format: "html", is_published: true, content: "<p>x</p>" });
    const res = await get(encodeURIComponent("bài viết"));
    expect(res.status).toBe(200);
  });

  it("answers an empty body for an empty page", async () => {
    db.seed({ slug: "empty", format: "html", is_published: true, content: "" });
    const res = await get("empty");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    expectPageHeaders(res);
  });

  it.each([
    ["a normal post", { format: "normal", is_published: true }],
    ["a draft", { format: "html", is_published: false }],
    ["a trashed post", { format: "html", is_published: true, deleted_at: "2026-12-10T08:00:00Z" }],
  ])("is a 404 with the same headers for %s", async (_name, row) => {
    db.seed({ slug: "x", content: "<p>secret</p>", ...row });
    const res = await get("x");
    expect(res.status).toBe(404);
    expectPageHeaders(res);
    expect(await res.text()).not.toContain("secret");
  });

  it("is a 404 for an unknown post", async () => {
    const res = await get("nothing");
    expect(res.status).toBe(404);
    expectPageHeaders(res);
  });

  it("is a 404 for a slug that does not decode", async () => {
    const res = await get("%E0%A4%A");
    expect(res.status).toBe(404);
    expectPageHeaders(res);
    expect(db.calls).toHaveLength(0);
  });

  it("is a 404 while the database has no format column", async () => {
    db = createFakeBlogs({ missing: ["format"] });
    mocks.client = db.client;
    db.seed({ slug: "x", is_published: true, content: "<p>x</p>" });
    expect((await get("x")).status).toBe(404);
  });

  it("throws on a database failure, so it is never cached as a 404", async () => {
    db.failNextRead({ message: "connection refused" });
    await expect(get("x")).rejects.toThrow("connection refused");
  });
});
