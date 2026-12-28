// @vitest-environment node
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE_SERIES } from "@/lib/guides";
import { HTML_POST_MAX_BYTES } from "@/lib/html-post";
import { createPostServer } from "@/lib/mcp/server";
import { listMdxSlugs } from "@/lib/sync-mdx-supabase";
import { createFakeBlogs, type FakeBlogs, type FakeRow } from "@/tests/helpers/fake-blogs";

// What a write does to the public pages is part of what is tested, so the call is
// counted and not run.
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/lib/public-cache", () => ({ refreshPublicPages: refresh }));

const ORIGIN = "https://site.test";
const USER = "00000000-0000-4000-8000-0000000000aa";

// Versions as the database writes them, with microseconds.
const V1 = "2026-10-20T03:28:47.586552+00:00";
const T1 = "2026-12-16T08:00:00.000Z";
const T2 = "2026-12-16T09:00:00.000Z";
const T3 = "2026-12-16T10:00:00.000Z";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LIVE = uuid(1);
const DRAFT = uuid(2);
const TRASH = uuid(3);

const NOTE = '<aside class="private-note" data-private-note=""><p>secret</p></aside>';
const BOOKMARK =
  '<a class="link-card" href="https://example.com/post" target="_blank" rel="noopener noreferrer" ' +
  'data-link-card="bookmark" data-url="https://example.com/post" data-title="T" data-image="" data-favicon="">' +
  '<span class="link-card-body"><span class="link-card-title">T</span></span></a>';

let db: FakeBlogs;
let client: Client | undefined;

type Reply = { isError: boolean; text: string; json: any };

async function connect(supabase: SupabaseClient = db.client): Promise<Client> {
  const server = createPostServer({ supabase, userId: USER, origin: ORIGIN });
  const [toServer, toClient] = InMemoryTransport.createLinkedPair();
  const connected = new Client({ name: "test-client", version: "1.0.0" });
  await Promise.all([server.connect(toServer), connected.connect(toClient)]);
  client = connected;
  return connected;
}

/** One tool call through the MCP server. An input the server refuses is an error reply too. */
async function call(name: string, args: Record<string, unknown> = {}): Promise<Reply> {
  const connected = client ?? (await connect());
  try {
    const result = await connected.callTool({ name, arguments: args });
    const text = (result.content as { type: string; text?: string }[])
      .map((part) => (part.type === "text" ? (part.text ?? "") : ""))
      .join("\n");
    const isError = Boolean(result.isError);
    return { isError, text, json: isError ? undefined : JSON.parse(text) };
  } catch (error) {
    return { isError: true, text: error instanceof Error ? error.message : String(error), json: undefined };
  }
}

const writes = () => db.calls.filter((call) => call.op !== "select");
const updates = () => db.calls.filter((call) => call.op === "update");

function seed(row: FakeRow = {}): FakeRow {
  return db.seed(row);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(T1));
  refresh.mockReset();
  client = undefined;
  db = createFakeBlogs();
  seed({
    id: LIVE,
    slug: "2026/10/20/live-post",
    title: "Live post",
    description: "About the live post",
    content: "<p>Live body</p>",
    tags: "aws, fcj",
    is_published: true,
    updated_at: V1,
  });
  seed({
    id: DRAFT,
    slug: "2026/11/01/a-draft",
    title: "A draft",
    content: "<p>Draft body</p>",
    updated_at: "2026-11-01T01:02:03.123456+00:00",
  });
  seed({
    id: TRASH,
    slug: "2026/09/01/thrown-away",
    title: "Thrown away",
    content: "<p>Gone</p>",
    deleted_at: "2026-12-01T00:00:00.000000+00:00",
  });
});

afterEach(async () => {
  await client?.close();
  vi.useRealTimers();
});

describe("the tools and what they say about themselves", () => {
  it("are the six of the spec, and each takes a strict object", async () => {
    const connected = await connect();
    const { tools } = await connected.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_draft",
      "get_post",
      "list_posts",
      "publish_post",
      "unpublish_post",
      "update_post",
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.additionalProperties, tool.name).toBe(false);
    }
  });

  it("create_draft and update_post name every series tag and section key of GUIDE_SERIES", async () => {
    const connected = await connect();
    const { tools } = await connected.listTools();
    for (const name of ["create_draft", "update_post"]) {
      const description = tools.find((tool) => tool.name === name)?.description ?? "";
      for (const series of GUIDE_SERIES) {
        expect(description, `${name}: ${series.tag}`).toContain(series.tag);
        for (const section of series.sections) {
          expect(description, `${name}: ${series.tag}/${section.key}`).toContain(section.key);
        }
      }
      expect(description).toMatch(/guide without a series tag has no public page/);
      expect(description).toMatch(/Do not repeat the title as a heading/);
      expect(description).toContain("yyyy/mm/dd/name");
    }
  });

  it("answer an input they refuse as a tool error that names the field, not as a protocol error", async () => {
    const connected = await connect();
    const refused = await connected.callTool({
      name: "create_draft",
      arguments: { title: "T", slug: "t", markdown: "x", is_published: true },
    });
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toContain("is_published");
    expect(db.rows.find((row) => row.slug === "t")).toBeUndefined();

    // A tool without input also works when the client leaves `arguments` out.
    const listed = await connected.callTool({ name: "list_posts" });
    expect(listed.isError).toBeFalsy();
  });

  it("neither create_draft nor update_post has a published field in its schema", async () => {
    const connected = await connect();
    const { tools } = await connected.listTools();
    for (const name of ["create_draft", "update_post"]) {
      const schema = tools.find((tool) => tool.name === name)!.inputSchema as { properties: object };
      expect(Object.keys(schema.properties)).not.toContain("is_published");
    }
  });
});

describe("list_posts", () => {
  it("lists the posts without content and without the deleted, the latest change first", async () => {
    const reply = await call("list_posts");
    expect(reply.isError).toBe(false);
    const posts = reply.json.posts as Record<string, unknown>[];
    // The draft was saved in November, the live post in October.
    expect(posts.map((post) => post.id)).toEqual([DRAFT, LIVE]);
    for (const post of posts) {
      expect(Object.keys(post)).not.toContain("content");
      expect(Object.keys(post)).not.toContain("html");
      expect(post).toHaveProperty("updated_at");
    }
    expect(posts[1]).toMatchObject({
      slug: "2026/10/20/live-post",
      title: "Live post",
      type: "article",
      is_published: true,
      tags: ["aws", "fcj"],
    });
    expect(reply.text).not.toContain("Live body");
    expect(reply.text).not.toContain("Thrown away");
  });

  it("gives a post whose tags are null an empty list", async () => {
    db.rows.find((row) => row.id === DRAFT)!.tags = null;
    const reply = await call("list_posts");
    expect(reply.json.posts.find((post: { id: string }) => post.id === DRAFT).tags).toEqual([]);
  });

  it("takes no input, and a field is an error", async () => {
    const reply = await call("list_posts", { include_deleted: true });
    expect(reply.isError).toBe(true);
  });
});

describe("get_post", () => {
  it("returns the stored HTML by slug and by id, with both links and the version", async () => {
    for (const ref of ["2026/10/20/live-post", LIVE]) {
      const reply = await call("get_post", { post: ref });
      expect(reply.isError).toBe(false);
      expect(reply.json).toMatchObject({
        id: LIVE,
        html: "<p>Live body</p>",
        updated_at: V1,
        is_published: true,
        tags: ["aws", "fcj"],
        description: "About the live post",
        edit_url: `${ORIGIN}/admin/edit/${LIVE}`,
        url: `${ORIGIN}/blog/2026/10/20/live-post`,
      });
    }
  });

  it("finds a draft too", async () => {
    const reply = await call("get_post", { post: "2026/11/01/a-draft" });
    expect(reply.json).toMatchObject({ id: DRAFT, is_published: false });
  });

  it("says a post that is unknown or in the trash is not found", async () => {
    for (const ref of ["nope", uuid(99), TRASH, "2026/09/01/thrown-away"]) {
      const reply = await call("get_post", { post: ref });
      expect(reply.isError, ref).toBe(true);
      expect(reply.text, ref).toMatch(/No post has the slug or id/);
      expect(reply.text, ref).toContain("list_posts");
    }
  });

  it("gives the waking-up message when the database cannot be reached", async () => {
    db.failNextRead({ message: "TypeError: fetch failed" });
    const reply = await call("get_post", { post: LIVE });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/waking up.*try again in a few seconds/i);
  });
});

describe("create_draft", () => {
  const input = {
    title: "A new post",
    slug: "2026/12/16/a-new-post",
    markdown: "## First\n\nSome **bold** text and a [link](https://example.com).",
  };

  it("stores a draft with the caller as author, and returns both links and the version", async () => {
    const reply = await call("create_draft", { ...input, description: "Short", tags: ["AWS", "fcj", "aws"] });
    expect(reply.isError).toBe(false);

    const stored = db.rows.find((row) => row.slug === input.slug)!;
    expect(stored).toMatchObject({
      title: "A new post",
      description: "Short",
      type: "article",
      tags: "aws, fcj",
      is_published: false,
      author_id: USER,
    });
    expect(stored.content).toContain("<h2>First</h2>");
    expect(stored.content).toContain('href="https://example.com"');

    expect(reply.json).toMatchObject({
      id: stored.id,
      slug: input.slug,
      is_published: false,
      updated_at: stored.updated_at,
      edit_url: `${ORIGIN}/admin/edit/${stored.id}`,
      url: `${ORIGIN}/blog/${input.slug}`,
      warnings: [],
    });
  });

  it("is never published, and a published field is an error that stores nothing", async () => {
    const before = db.rows.length;
    const reply = await call("create_draft", { ...input, is_published: true });
    expect(reply.isError).toBe(true);
    expect(db.rows).toHaveLength(before);
    expect(writes()).toHaveLength(0);

    const ok = await call("create_draft", input);
    expect(ok.json.is_published).toBe(false);
  });

  it("does not refresh the public pages", async () => {
    await call("create_draft", input);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a guide in a series has its address under the series, and a guide without one has a warning", async () => {
    const inSeries = await call("create_draft", {
      ...input,
      slug: "caching-basics",
      type: "guide",
      tags: ["system-design"],
      guide_section: "concepts",
      guide_order: 2,
    });
    expect(inSeries.json.url).toBe(`${ORIGIN}/series/system-design/caching-basics`);
    expect(inSeries.json.warnings).toEqual([]);
    expect(db.rows.find((row) => row.slug === "caching-basics")).toMatchObject({
      type: "guide",
      guide_section: "concepts",
      guide_order: 2,
    });

    const lone = await call("create_draft", { ...input, slug: "no-series", type: "guide" });
    expect(lone.isError).toBe(false);
    expect(lone.json.url).toBe(`${ORIGIN}/blog/no-series`);
    expect(lone.json.warnings.join(" ")).toMatch(/no series tag.*no public page/);
    expect(lone.json.warnings.join(" ")).toContain("system-design");

    const wrongSection = await call("create_draft", {
      ...input,
      slug: "odd-section",
      type: "guide",
      tags: ["java-core"],
      guide_section: "concepts",
    });
    expect(wrongSection.json.warnings.join(" ")).toMatch(/not a section of java-core.*intro/);
  });

  it("puts what the converter warns about into the result", async () => {
    const reply = await call("create_draft", {
      ...input,
      markdown: "Text\n\n#### Four\n\nA footnote[^1].\n\n[^1]: the note",
    });
    expect(reply.isError).toBe(false);
    const warnings = reply.json.warnings as string[];
    expect(warnings.some((warning) => /heading 4 became heading 3/.test(warning))).toBe(true);
    expect(warnings.some((warning) => /footnote/.test(warning))).toBe(true);
  });

  it("refuses a slug that another post has, one in the trash has, or an MDX post owns", async () => {
    const mdxSlug = (await listMdxSlugs())[0];
    expect(mdxSlug, "contents/blogs has MDX posts").toBeTruthy();

    const cases: [string, RegExp][] = [
      ["2026/10/20/live-post", /already used by another post/],
      ["2026/09/01/thrown-away", /held by a post in the trash/],
      [mdxSlug, /belongs to an MDX post/],
    ];
    for (const [slug, message] of cases) {
      const reply = await call("create_draft", { ...input, slug });
      expect(reply.isError, slug).toBe(true);
      expect(reply.text, slug).toMatch(message);
      expect(reply.text, slug).toContain("Choose another slug");
    }
    expect(writes()).toHaveLength(0);
  });

  it("refuses a slug of the wrong shape, an empty title and an unknown field", async () => {
    for (const slug of ["Has Capitals", "2026/12/16/", "/leading", "a b", "ünï"]) {
      expect((await call("create_draft", { ...input, slug })).isError, slug).toBe(true);
    }
    expect((await call("create_draft", { ...input, title: "  " })).isError).toBe(true);
    expect((await call("create_draft", { ...input, type: "post" })).isError).toBe(true);
    expect((await call("create_draft", { ...input, cover: "x.png" })).isError).toBe(true);
    expect(writes()).toHaveLength(0);
  });

  it("is a tool error, not a success, when the write fails, the policy refuses it or the connection breaks", async () => {
    db.failNextWrite({ message: "value too long for type", code: "22001" });
    const rejected = await call("create_draft", input);
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toMatch(/database rejected the write/);

    const policy = createFakeBlogs({ admin: false });
    client = undefined;
    await connect(policy.client);
    const refused = await call("create_draft", input);
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/refused the write/);
    expect(refused.text).toContain("admin");
    expect(policy.rows).toHaveLength(0);

    client = undefined;
    await connect(db.client);
    db.failNextWrite({ message: "TypeError: fetch failed" });
    const broken = await call("create_draft", input);
    expect(broken.isError).toBe(true);
    expect(broken.text).toMatch(/connection failed during the write.*may have been saved.*get_post/i);
    expect(db.rows.find((row) => row.slug === input.slug)).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports a taken slug that the database finds after the check as a clear error", async () => {
    db.failNextWrite({ message: "duplicate key value", code: "23505" });
    const reply = await call("create_draft", input);
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/slug is already used/);
  });
});

describe("update_post: what it changes and what it keeps", () => {
  it("keeps the fields that were not sent, and returns the old value of those that were", async () => {
    const reply = await call("update_post", { post: "2026/10/20/live-post", title: "A better title" });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({ title: "Live post" });
    expect(reply.json.title).toBe("A better title");

    expect(db.get(LIVE)).toMatchObject({
      title: "A better title",
      slug: "2026/10/20/live-post",
      description: "About the live post",
      content: "<p>Live body</p>",
      tags: "aws, fcj",
      is_published: true,
      type: "article",
    });
    expect(Object.keys(updates().at(-1)!.payload!).sort()).toEqual(["title", "updated_at"]);
  });

  it("returns the old values under the tool's own names, tags as a list", async () => {
    const reply = await call("update_post", {
      post: LIVE,
      description: "New summary",
      tags: ["system-design", "AWS"],
      type: "guide",
      guide_section: "concepts",
      guide_order: 4,
    });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({
      description: "About the live post",
      tags: ["aws", "fcj"],
      type: "article",
      guide_section: null,
      guide_order: null,
    });
    expect(db.get(LIVE)).toMatchObject({
      description: "New summary",
      tags: "system-design, aws",
      type: "guide",
      guide_section: "concepts",
      guide_order: 4,
    });
    // A guide in a series has its address under the series.
    expect(reply.json.url).toBe(`${ORIGIN}/series/system-design/2026/10/20/live-post`);
  });

  it("clears a field with null, and an empty list clears the tags", async () => {
    db.rows.find((row) => row.id === LIVE)!.tags = null;
    const reply = await call("update_post", { post: LIVE, description: null, tags: [] });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({ description: "About the live post", tags: [] });
    expect(db.get(LIVE)).toMatchObject({ description: null, tags: null });
  });

  it("rewrites the text from Markdown, and returns the old stored HTML under markdown", async () => {
    const reply = await call("update_post", { post: LIVE, markdown: "## New text\n\nSecond paragraph." });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({ markdown: "<p>Live body</p>" });
    expect(db.get(LIVE)!.content).toContain("<h2>New text</h2>");
    expect(db.get(LIVE)!.title).toBe("Live post");
  });

  it("edits parts of the stored HTML with replacements, and returns the old HTML under replacements", async () => {
    const reply = await call("update_post", {
      post: LIVE,
      replacements: [
        { old_text: "Live body", new_text: "Edited body" },
        { old_text: "Edited", new_text: "Better" },
      ],
    });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({ replacements: "<p>Live body</p>" });
    expect(db.get(LIVE)!.content).toBe("<p>Better body</p>");
  });

  it("writes nothing when a text to replace is missing, occurs twice, or the result is unsafe", async () => {
    db.rows.find((row) => row.id === LIVE)!.content = "<p>one</p><p>one</p>";
    const cases: [{ old_text: string; new_text: string }[], RegExp][] = [
      [[{ old_text: "absent", new_text: "x" }], /was not found/],
      [[{ old_text: "one", new_text: "x" }], /occurs 2 times/],
      [[{ old_text: "<p>one</p><p>one</p>", new_text: "<script>alert(1)</script>" }], /adds HTML the editor never writes/],
    ];
    for (const [replacements, message] of cases) {
      const reply = await call("update_post", { post: LIVE, replacements });
      expect(reply.isError).toBe(true);
      expect(reply.text).toMatch(message);
    }
    expect(updates()).toHaveLength(0);
    expect(db.get(LIVE)!.content).toBe("<p>one</p><p>one</p>");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refuses markdown and replacements together, and a call that changes nothing", async () => {
    const both = await call("update_post", {
      post: LIVE,
      markdown: "x",
      replacements: [{ old_text: "Live", new_text: "Dead" }],
    });
    expect(both.isError).toBe(true);
    expect(both.text).toMatch(/either markdown.*or replacements/);

    const nothing = await call("update_post", { post: LIVE });
    expect(nothing.isError).toBe(true);
    expect(nothing.text).toMatch(/Nothing to change/);

    const onlyOptions = await call("update_post", { post: LIVE, accept_loss: true, expected_updated_at: V1 });
    expect(onlyOptions.isError).toBe(true);
    expect(onlyOptions.text).toMatch(/Nothing to change/);
    expect(writes()).toHaveLength(0);
  });

  it("does not take a published field, or any other field it does not list", async () => {
    for (const extra of [{ is_published: true }, { deleted_at: null }, { content: "<p>x</p>" }, { id: "x" }]) {
      const reply = await call("update_post", { post: LIVE, title: "T", ...extra });
      expect(reply.isError, JSON.stringify(extra)).toBe(true);
    }
    expect(writes()).toHaveLength(0);
    expect(db.get(LIVE)!.title).toBe("Live post");
  });

  it("says an unknown post and a post in the trash are not found, and writes nothing", async () => {
    for (const ref of ["nope", uuid(99), TRASH, "2026/09/01/thrown-away"]) {
      const reply = await call("update_post", { post: ref, title: "T" });
      expect(reply.isError, ref).toBe(true);
      expect(reply.text, ref).toMatch(/No post has the slug or id/);
    }
    expect(writes()).toHaveLength(0);
    expect(db.get(TRASH)!.title).toBe("Thrown away");
  });

  it("changes a slug to a free one, warns for a live post, and refuses a used one", async () => {
    const mdxSlug = (await listMdxSlugs())[0];
    for (const [slug, message] of [
      ["2026/11/01/a-draft", /already used by another post/],
      ["2026/09/01/thrown-away", /held by a post in the trash/],
      [mdxSlug, /belongs to an MDX post/],
    ] as [string, RegExp][]) {
      const reply = await call("update_post", { post: LIVE, slug });
      expect(reply.isError, slug).toBe(true);
      expect(reply.text, slug).toMatch(message);
    }
    expect(updates()).toHaveLength(0);

    // Its own slug is no clash.
    const same = await call("update_post", { post: LIVE, slug: "2026/10/20/live-post", title: "Same slug" });
    expect(same.isError).toBe(false);
    expect(same.json.warnings).toEqual([]);

    const moved = await call("update_post", { post: LIVE, slug: "2026/12/16/moved" });
    expect(moved.isError).toBe(false);
    expect(moved.json.previous).toEqual({ slug: "2026/10/20/live-post" });
    expect(moved.json.url).toBe(`${ORIGIN}/blog/2026/12/16/moved`);
    expect(moved.json.warnings.join(" ")).toContain(
      `old link ${ORIGIN}/blog/2026/10/20/live-post no longer works`,
    );
  });

  it("names the series address as the old link when a live guide in a series changes its slug", async () => {
    seed({
      id: uuid(4),
      slug: "caching-basics",
      title: "Caching basics",
      type: "guide",
      tags: "system-design",
      guide_section: "concepts",
      content: "<p>Guide</p>",
      is_published: true,
    });
    const moved = await call("update_post", { post: "caching-basics", slug: "caching-intro" });
    expect(moved.isError).toBe(false);
    expect(moved.json.url).toBe(`${ORIGIN}/series/system-design/caching-intro`);
    expect(moved.json.warnings.join(" ")).toContain(
      `old link ${ORIGIN}/series/system-design/caching-basics no longer works`,
    );
  });

  it("puts the converter's warnings into the result", async () => {
    const reply = await call("update_post", { post: DRAFT, markdown: "Text\n\n##### Five" });
    expect(reply.isError).toBe(false);
    expect((reply.json.warnings as string[]).some((warning) => /heading 5 became heading 3/.test(warning))).toBe(true);
  });
});

describe("update_post: link cards and private notes", () => {
  it.each([
    ["a link card", BOOKMARK, /1 link card\(s\)/],
    ["a private note", NOTE, /1 private note\(s\)/],
  ])("refuses a full Markdown rewrite over %s without accept_loss", async (_name, block, message) => {
    const content = `<p>Before</p>${block}<p>After</p>`;
    db.rows.find((row) => row.id === LIVE)!.content = content;

    const refused = await call("update_post", { post: LIVE, markdown: "Everything new" });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(message);
    expect(refused.text).toContain("accept_loss");
    expect(refused.text).toContain("replacements");
    expect(updates()).toHaveLength(0);
    expect(db.get(LIVE)!.content).toBe(content);

    const accepted = await call("update_post", { post: LIVE, markdown: "Everything new", accept_loss: true });
    expect(accepted.isError).toBe(false);
    expect(accepted.json.warnings.join(" ")).toMatch(/dropped, as accept_loss allowed/);
    expect(accepted.json.previous.markdown).toBe(content);
    expect(db.get(LIVE)!.content).not.toContain("data-");
  });

  it("lets replacements edit around them, and keeps the block", async () => {
    db.rows.find((row) => row.id === LIVE)!.content = `<p>Before</p>${NOTE}<p>After</p>`;
    const reply = await call("update_post", {
      post: LIVE,
      replacements: [{ old_text: "Before", new_text: "Changed" }],
    });
    expect(reply.isError).toBe(false);
    expect(db.get(LIVE)!.content).toBe(`<p>Changed</p>${NOTE}<p>After</p>`);
  });

  it("lets Markdown replace a post that has neither, with no accept_loss", async () => {
    const reply = await call("update_post", { post: LIVE, markdown: "Plain text" });
    expect(reply.isError).toBe(false);
    expect(reply.json.warnings).toEqual([]);
  });
});

describe("update_post: a post that changed elsewhere", () => {
  it("writes nothing when expected_updated_at is not the version the post has", async () => {
    const reply = await call("update_post", {
      post: LIVE,
      title: "Late edit",
      expected_updated_at: "2026-10-19T00:00:00.000000+00:00",
    });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/changed since it was read/);
    expect(reply.text).toContain(V1);
    expect(reply.text).toContain("get_post");
    expect(updates()).toHaveLength(0);
    expect(db.get(LIVE)!.title).toBe("Live post");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("compares the version as the text the database wrote, microseconds included", async () => {
    // The same instant to the millisecond, but not the same text.
    const reply = await call("update_post", {
      post: LIVE,
      title: "Late edit",
      expected_updated_at: "2026-10-20T03:28:47.586+00:00",
    });
    expect(reply.isError).toBe(true);
    expect(updates()).toHaveLength(0);

    const exact = await call("update_post", { post: LIVE, title: "On time", expected_updated_at: V1 });
    expect(exact.isError).toBe(false);
    expect(db.get(LIVE)!.title).toBe("On time");
  });

  it("does not overwrite a save that lands between its read and its write, even with no expected_updated_at", async () => {
    // An old /admin tab saves after the tool read the post and before it wrote.
    const from = db.client.from.bind(db.client);
    (db.client as any).from = (table: string) => {
      const query = from(table) as any;
      const update = query.update.bind(query);
      query.update = (payload: Record<string, unknown>) => {
        Object.assign(db.get(LIVE)!, { title: "Tab save", updated_at: "2026-12-16T08:30:00.000000+00:00" });
        return update(payload);
      };
      return query;
    };

    const reply = await call("update_post", { post: LIVE, title: "Claude's title" });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/changed since it was read.*Read it again with get_post/);
    expect(reply.text).toContain("2026-12-16T08:30:00.000000+00:00");
    expect(db.get(LIVE)).toMatchObject({ title: "Tab save", updated_at: "2026-12-16T08:30:00.000000+00:00" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("gives the same answer to a publish that loses the race", async () => {
    const from = db.client.from.bind(db.client);
    (db.client as any).from = (table: string) => {
      const query = from(table) as any;
      const update = query.update.bind(query);
      query.update = (payload: Record<string, unknown>) => {
        Object.assign(db.get(DRAFT)!, { content: "<p>Edited in a tab</p>", updated_at: "2026-12-16T08:30:00.000000+00:00" });
        return update(payload);
      };
      return query;
    };

    const reply = await call("publish_post", { post: DRAFT });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/changed since it was read/);
    expect(db.get(DRAFT)!.is_published).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("the updated_at of a write is the expected_updated_at of the next one", async () => {
    const first = await call("update_post", { post: LIVE, title: "One" });
    expect(first.isError).toBe(false);
    expect(first.json.updated_at).toBe(db.get(LIVE)!.updated_at);
    expect(first.json.updated_at).not.toBe(V1);

    vi.setSystemTime(new Date(T2));
    const second = await call("update_post", {
      post: LIVE,
      title: "Two",
      expected_updated_at: first.json.updated_at,
    });
    expect(second.isError).toBe(false);
    expect(second.json.previous).toEqual({ title: "One" });

    vi.setSystemTime(new Date(T3));
    const stale = await call("update_post", {
      post: LIVE,
      title: "Three",
      expected_updated_at: first.json.updated_at,
    });
    expect(stale.isError).toBe(true);
    expect(db.get(LIVE)!.title).toBe("Two");

    // The version of a created post works the same way.
    const created = await call("create_draft", { title: "N", slug: "n", markdown: "x" });
    vi.setSystemTime(new Date("2026-12-16T11:00:00.000Z"));
    const next = await call("update_post", {
      post: created.json.id,
      title: "N2",
      expected_updated_at: created.json.updated_at,
    });
    expect(next.isError).toBe(false);
  });
});

describe("publish_post and unpublish_post", () => {
  it("publish sets the flag, keeps the text, bumps the version, and returns both links", async () => {
    vi.setSystemTime(new Date(T2));
    const reply = await call("publish_post", { post: "2026/11/01/a-draft" });
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({
      id: DRAFT,
      is_published: true,
      previous: { is_published: false },
      edit_url: `${ORIGIN}/admin/edit/${DRAFT}`,
      url: `${ORIGIN}/blog/2026/11/01/a-draft`,
      warnings: [],
    });
    expect(db.get(DRAFT)).toMatchObject({ is_published: true, content: "<p>Draft body</p>", title: "A draft" });
    expect(reply.json.updated_at).toBe(db.get(DRAFT)!.updated_at);
    expect(reply.json.updated_at).not.toBe("2026-11-01T01:02:03.123456+00:00");
    expect(Object.keys(updates().at(-1)!.payload!).sort()).toEqual(["is_published", "updated_at"]);
  });

  it("unpublish takes a post back to a draft and keeps the text", async () => {
    const reply = await call("unpublish_post", { post: LIVE });
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({ is_published: false, previous: { is_published: true } });
    expect(db.get(LIVE)).toMatchObject({ is_published: false, content: "<p>Live body</p>", title: "Live post" });
    expect(reply.json.updated_at).not.toBe(V1);
  });

  it("publish warns about a guide that has no public page", async () => {
    db.rows.find((row) => row.id === DRAFT)!.type = "guide";
    const reply = await call("publish_post", { post: DRAFT });
    expect(reply.isError).toBe(false);
    expect(reply.json.warnings.join(" ")).toMatch(/no series tag/);
  });

  it("says an unknown post and a post in the trash are not found, and writes nothing", async () => {
    for (const tool of ["publish_post", "unpublish_post"]) {
      for (const ref of ["nope", TRASH]) {
        const reply = await call(tool, { post: ref });
        expect(reply.isError, `${tool} ${ref}`).toBe(true);
        expect(reply.text).toMatch(/No post has the slug or id/);
      }
    }
    expect(writes()).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("take only a post, and a field is an error", async () => {
    for (const tool of ["publish_post", "unpublish_post", "get_post"]) {
      expect((await call(tool, { post: LIVE, is_published: true })).isError, tool).toBe(true);
      expect((await call(tool, {})).isError, tool).toBe(true);
    }
    expect(writes()).toHaveLength(0);
  });
});

describe("which writes refresh the public pages", () => {
  it("a write to a live post does, once", async () => {
    await call("update_post", { post: LIVE, title: "Live edit" });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a write to a draft does not", async () => {
    await call("update_post", { post: DRAFT, title: "Draft edit", markdown: "New draft text" });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("publish and unpublish do", async () => {
    await call("publish_post", { post: DRAFT });
    expect(refresh).toHaveBeenCalledTimes(1);
    await call("unpublish_post", { post: LIVE });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("a write that fails, and a read, do not", async () => {
    db.failNextWrite({ message: "value too long", code: "22001" });
    await call("update_post", { post: LIVE, title: "x" });
    db.failNextWrite({ message: "value too long", code: "22001" });
    await call("publish_post", { post: DRAFT });
    await call("list_posts");
    await call("get_post", { post: LIVE });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a refresh that throws is a warning, and the saved write is still reported as saved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    refresh.mockImplementationOnce(() => {
      throw new Error("Invariant: no store");
    });
    const reply = await call("update_post", { post: LIVE, title: "Saved anyway" });
    error.mockRestore();
    expect(reply.isError).toBe(false);
    expect(reply.json.warnings.join(" ")).toMatch(/saved, but the public pages could not be refreshed/);
    expect(db.get(LIVE)!.title).toBe("Saved anyway");
  });
});

describe("a write that does not go through is never a success", () => {
  it("a database error says what it was and changes nothing", async () => {
    db.failNextWrite({ message: "value too long for type", code: "22001" });
    const reply = await call("update_post", { post: LIVE, title: "x" });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/database rejected the write: value too long/);
    expect(db.get(LIVE)!.title).toBe("Live post");
  });

  it("the table policy hiding the write is a refusal that names the admin claim", async () => {
    const policy = createFakeBlogs({ admin: false });
    const live = policy.seed({ id: LIVE, slug: "live", is_published: true, title: "Live", updated_at: V1 });
    client = undefined;
    await connect(policy.client);

    for (const [tool, args] of [
      ["update_post", { post: LIVE, title: "Changed" }],
      ["unpublish_post", { post: LIVE }],
    ] as const) {
      const reply = await call(tool, args);
      expect(reply.isError, tool).toBe(true);
      expect(reply.text, tool).toMatch(/refused the write.*admin claim/);
    }
    expect(live).toMatchObject({ title: "Live", is_published: true, updated_at: V1 });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a post that is deleted after the tool read it is reported as gone", async () => {
    const from = db.client.from.bind(db.client);
    (db.client as any).from = (table: string) => {
      const query = from(table) as any;
      const update = query.update.bind(query);
      query.update = (payload: Record<string, unknown>) => {
        db.rows.splice(db.rows.indexOf(db.get(LIVE)!), 1);
        return update(payload);
      };
      return query;
    };
    const reply = await call("update_post", { post: LIVE, title: "x" });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/no longer exists/);
  });

  it.each([
    ["update_post", { post: LIVE, title: "x" }],
    ["publish_post", { post: DRAFT }],
    ["unpublish_post", { post: LIVE }],
  ] as const)(
    "%s that fails to connect tells the caller to read the post before trying again",
    async (tool, args) => {
      const before = structuredClone(db.rows);
      db.failNextWrite({ message: "TypeError: fetch failed" });
      const reply = await call(tool, args);
      expect(reply.isError).toBe(true);
      expect(reply.text).toMatch(/connection failed during the write/i);
      expect(reply.text).toMatch(/may have been saved/);
      expect(reply.text).toMatch(/Read the post again with get_post before trying again/);
      // Not the message that reads give.
      expect(reply.text).not.toMatch(/waking up/);
      expect(db.rows).toEqual(before);
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("an answer that is not the database's, such as a gateway page, is treated as a failed connection", async () => {
    db.failNextWrite({ message: "<html><body>502 Bad Gateway</body></html>" });
    const reply = await call("update_post", { post: LIVE, title: "x" });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/may have been saved/);
  });

  it("a client that throws during the write is treated the same way", async () => {
    const from = db.client.from.bind(db.client);
    (db.client as any).from = (table: string) => {
      const query = from(table) as any;
      query.update = () => {
        throw new Error("socket hang up");
      };
      return query;
    };
    const reply = await call("publish_post", { post: DRAFT });
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/may have been saved/);
  });
});

describe("a read that cannot be answered", () => {
  /** A client whose reads start and never answer, as a sleeping database does. */
  function hangingReads(): { client: SupabaseClient; started: () => number } {
    let started = 0;
    const never: any = new Proxy(
      {},
      {
        get: (_target, key) => (key === "then" ? () => {} : () => never),
      },
    );
    const wrapped = {
      from(table: string) {
        const query = db.client.from(table) as any;
        return {
          select: () => {
            started += 1;
            return never;
          },
          insert: query.insert.bind(query),
          update: query.update.bind(query),
          delete: query.delete.bind(query),
        };
      },
    } as unknown as SupabaseClient;
    return { client: wrapped, started: () => started };
  }

  it.each([
    ["list_posts", {}],
    ["get_post", { post: LIVE }],
    ["update_post", { post: LIVE, title: "x" }],
    ["publish_post", { post: DRAFT }],
    ["unpublish_post", { post: LIVE }],
    ["create_draft", { title: "N", slug: "2026/12/16/n", markdown: "x" }],
  ] as const)("%s that times out gives the waking-up message and writes nothing", async (tool, args) => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(new Date(T1));
    const hanging = hangingReads();
    await connect(hanging.client);

    const pending = call(tool, args);
    await vi.waitFor(() => expect(hanging.started()).toBe(1));
    await vi.advanceTimersByTimeAsync(8000);
    const reply = await pending;

    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/waking up.*try again in a few seconds/i);
    expect(writes()).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ["update_post", { post: LIVE, title: "x" }],
    ["publish_post", { post: DRAFT }],
    ["create_draft", { title: "N", slug: "2026/12/16/n", markdown: "x" }],
  ] as const)("%s whose read fails to connect gives the waking-up message and writes nothing", async (tool, args) => {
    db.failNextRead({ message: "TypeError: fetch failed" });
    const reply = await call(tool, args);
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/waking up/);
    expect(writes()).toHaveLength(0);
  });

  it("a read that the database answers with an error says so, and is not the waking-up message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.failNextRead({ message: "permission denied for table blogs", code: "42501" });
    const reply = await call("list_posts");
    expect(reply.isError).toBe(true);
    expect(reply.text).toMatch(/could not read the posts: permission denied/);
    expect(reply.text).not.toMatch(/waking up/);
  });
});

describe("HTML posts", () => {
  const HTML_ID = uuid(5);
  // Text that the pipeline of normal posts would change: a doctype, a script, a
  // style, an unclosed tag, a private note and CRLF line breaks.
  const PAGE =
    "<!doctype html>\r\n<html><head><style>b{color:red}</style></head>\n" +
    `<body><h1>Alpha</h1><p>open<script>const a = "<aside>";</script>${NOTE}</body></html>`;

  const seedPage = (row: FakeRow = {}) =>
    seed({ id: HTML_ID, slug: "a-page", title: "A page", format: "html", content: PAGE, updated_at: V1, ...row });
  const tooBig = "a".repeat(HTML_POST_MAX_BYTES + 1);
  const input = { title: "A page", slug: "a-page", html: PAGE };

  it("create_draft stores html exactly as sent, as a draft of an article", async () => {
    const reply = await call("create_draft", input);
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({ format: "html", type: "article", is_published: false, warnings: [] });
    expect(db.get(reply.json.id)).toMatchObject({ format: "html", content: PAGE, is_published: false });
  });

  it("create_draft for a normal post says so and does not name the column", async () => {
    const reply = await call("create_draft", { title: "N", slug: "n", markdown: "Text about <html> tags" });
    expect(reply.isError).toBe(false);
    expect(reply.json.format).toBe("normal");
    expect(Object.keys(writes()[0].payload!)).not.toContain("format");
  });

  it("create_draft takes exactly one of markdown and html", async () => {
    for (const args of [
      { ...input, markdown: "x" },
      { title: "A page", slug: "a-page" },
    ]) {
      const reply = await call("create_draft", args);
      expect(reply.isError).toBe(true);
      expect(reply.text).toMatch(/either markdown.*or html/);
    }
    expect(writes()).toHaveLength(0);
  });

  it.each(["<!DOCTYPE html><p>x</p>", "\n  <html lang=\"en\"><body>x</body></html>", "\uFEFF<!-- c -->\n<!doctype html>"])(
    "refuses Markdown that is a whole page (%j), and points to html",
    async (markdown) => {
      for (const [tool, args] of [
        ["create_draft", { title: "N", slug: "n", markdown }],
        ["update_post", { post: DRAFT, markdown }],
      ] as const) {
        const reply = await call(tool, args);
        expect(reply.isError, tool).toBe(true);
        expect(reply.text, tool).toMatch(/whole HTML page.*`html`/);
      }
      expect(writes()).toHaveLength(0);
    },
  );

  const chapter = { type: "guide", tags: ["java-core"], guide_section: "internals", guide_order: 3 } as const;

  it("create_draft makes an HTML post a chapter of a series", async () => {
    const reply = await call("create_draft", { ...input, ...chapter });
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({ format: "html", type: "guide", warnings: [] });
    expect(reply.json.url).toMatch(/\/series\/java-core\/a-page$/);
    expect(db.get(reply.json.id)).toMatchObject({ content: PAGE, guide_section: "internals", guide_order: 3 });
  });

  it("update_post moves a live HTML post from the blog into a series, and leaves the page alone", async () => {
    seedPage({ type: "article", is_published: true });
    const reply = await call("update_post", { post: HTML_ID, ...chapter });
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({ format: "html", type: "guide", previous: { type: "article" }, warnings: [] });
    expect(reply.json.url).toMatch(/\/series\/java-core\/a-page$/);
    expect(db.get(HTML_ID)!.content).toBe(PAGE);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("warns about an HTML guide that has no series tag", async () => {
    seedPage();
    const reply = await call("update_post", { post: HTML_ID, type: "guide" });
    expect(reply.isError).toBe(false);
    expect(reply.json.warnings).toEqual([expect.stringMatching(/no series tag/)]);
  });

  it("refuses content over the limit: created, replaced, or grown by replacements", async () => {
    seedPage();
    const half = "é".repeat(HTML_POST_MAX_BYTES / 2);
    for (const [tool, args] of [
      ["create_draft", { ...input, slug: "new-page", html: tooBig }],
      ["update_post", { post: HTML_ID, html: tooBig }],
      ["update_post", { post: HTML_ID, replacements: [{ old_text: "Alpha", new_text: half }] }],
    ] as const) {
      const reply = await call(tool, args);
      expect(reply.isError, tool).toBe(true);
      expect(reply.text, tool).toMatch(/limit is 2 MB.*Upload the images/);
    }
    expect(writes()).toHaveLength(0);
    expect(db.get(HTML_ID)!.content).toBe(PAGE);
  });

  it("takes content of exactly the limit", async () => {
    const reply = await call("create_draft", { ...input, html: "a".repeat(HTML_POST_MAX_BYTES) });
    expect(reply.isError).toBe(false);
  });

  it("update_post replaces the whole text with html, exactly, and previous holds the old text", async () => {
    seedPage({ is_published: true });
    const next = "<p>new\r\n<script>go()</script>";
    const reply = await call("update_post", { post: HTML_ID, html: next });
    expect(reply.isError).toBe(false);
    expect(reply.json).toMatchObject({ format: "html", previous: { html: PAGE }, warnings: [] });
    expect(db.get(HTML_ID)!.content).toBe(next);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("replacements edit the exact text, with no safety list and no normalizing", async () => {
    seedPage();
    const reply = await call("update_post", {
      post: HTML_ID,
      replacements: [{ old_text: "Alpha", new_text: "Beta$&<script src=x></script>" }],
    });
    expect(reply.isError).toBe(false);
    expect(reply.json.previous).toEqual({ replacements: PAGE });
    expect(db.get(HTML_ID)!.content).toBe(PAGE.replace("Alpha", () => "Beta$&<script src=x></script>"));
  });

  it("replacements write nothing unless each old text occurs exactly once", async () => {
    seedPage();
    for (const [old_text, message] of [
      ["absent", /Replacement 2.*not found/],
      ["html", /Replacement 2.*occurs 3 times/],
    ] as const) {
      const reply = await call("update_post", {
        post: HTML_ID,
        replacements: [
          { old_text: "Alpha", new_text: "Beta" },
          { old_text, new_text: "x" },
        ],
      });
      expect(reply.isError).toBe(true);
      expect(reply.text).toMatch(message);
    }
    expect(writes()).toHaveLength(0);
    expect(db.get(HTML_ID)!.content).toBe(PAGE);
  });

  it("refuses markdown for an HTML post and html for a normal post, and says what to send", async () => {
    seedPage();
    const markdown = await call("update_post", { post: HTML_ID, markdown: "x", accept_loss: true });
    expect(markdown.isError).toBe(true);
    expect(markdown.text).toMatch(/HTML post.*`html`.*`replacements`/);

    const html = await call("update_post", { post: DRAFT, html: "<p>x</p>" });
    expect(html.isError).toBe(true);
    expect(html.text).toMatch(/normal post.*`markdown`.*`replacements`/);
    expect(writes()).toHaveLength(0);
  });

  it("update_post takes at most one of markdown, html and replacements", async () => {
    seedPage();
    const replacements = [{ old_text: "Alpha", new_text: "Beta" }];
    for (const text of [{ markdown: "x", html: "y" }, { html: "y", replacements }]) {
      const reply = await call("update_post", { post: HTML_ID, ...text });
      expect(reply.isError).toBe(true);
      expect(reply.text).toMatch(/only one of markdown, html/);
    }
    expect(writes()).toHaveLength(0);
  });

  it("publish_post refuses an empty HTML post, and publishes one with text", async () => {
    seedPage({ content: "  \n " });
    const refused = await call("publish_post", { post: HTML_ID });
    expect(refused.isError).toBe(true);
    expect(refused.text).toMatch(/empty.*`html`/);
    expect(writes()).toHaveLength(0);

    db.get(HTML_ID)!.content = PAGE;
    const published = await call("publish_post", { post: HTML_ID });
    expect(published.json).toMatchObject({ format: "html", is_published: true });
    expect(db.get(HTML_ID)!.content).toBe(PAGE);
  });

  it("list_posts, get_post and every write say the format", async () => {
    seedPage();
    const listed = await call("list_posts");
    const formats = Object.fromEntries(
      listed.json.posts.map((post: { id: string; format: string }) => [post.id, post.format]),
    );
    expect(formats).toEqual({ [HTML_ID]: "html", [LIVE]: "normal", [DRAFT]: "normal" });
    expect((await call("get_post", { post: HTML_ID })).json).toMatchObject({ format: "html", html: PAGE });
    for (const tool of ["publish_post", "unpublish_post"]) {
      expect((await call(tool, { post: HTML_ID })).json.format, tool).toBe("html");
    }
    expect((await call("update_post", { post: DRAFT, title: "T" })).json.format).toBe("normal");
  });

  it("list_posts and normal writes work while the column is missing, and html says what to run", async () => {
    db = createFakeBlogs({ missing: ["format"] });
    seed({ id: DRAFT, slug: "d", title: "D", content: "<p>x</p>" });

    const listed = await call("list_posts");
    expect(listed.isError).toBe(false);
    expect(listed.json.posts).toMatchObject([{ id: DRAFT, format: "normal" }]);
    expect((await call("create_draft", { title: "N", slug: "n", markdown: "x" })).json.format).toBe("normal");

    const html = await call("create_draft", input);
    expect(html.isError).toBe(true);
    expect(html.text).toContain("supabase/add_blogs_format_column.sql");
  });

  it("the descriptions state the limits of an HTML post", async () => {
    const connected = await connect();
    const { tools } = await connected.listTools();
    for (const name of ["create_draft", "update_post"]) {
      const description = tools.find((tool) => tool.name === name)?.description ?? "";
      for (const limit of [
        "localStorage",
        "YouTube",
        'target="_top"',
        'target="_blank"',
        "viewport",
        "heading",
        "56px",
        "width of 0",
        "ResizeObserver",
        "2 MB",
      ]) {
        expect(description, `${name}: ${limit}`).toContain(limit);
      }
    }
  });
});
