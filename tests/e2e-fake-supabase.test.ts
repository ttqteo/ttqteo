// @vitest-environment node
// The fake Supabase of the scripted scenario (scripts/e2e) must answer as the
// real one does in the two places where the real MCP client and the editor
// notice the difference. The scenario itself is the proof that the site works;
// this keeps the fake honest.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFakeSupabase } from "../scripts/e2e/fake-supabase.mjs";

let fake: Awaited<ReturnType<typeof startFakeSupabase>>;

/** The fake is plain JavaScript, so its rows are typed as `{}`: this is the part of a row that the tests read. */
type Row = { id: string; slug: string; title: string };
const seed = (slug: string, title: string) => fake.seedBlog({ slug, title }) as Row;
const rowOf = (id: string) => fake.blog(id) as Row | null;

beforeAll(async () => {
  fake = await startFakeSupabase({ siteUrl: "http://localhost:1" });
});

afterAll(async () => {
  await fake.close();
});

async function register(input: Record<string, unknown>) {
  const response = await fetch(`${fake.url}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Test app",
      redirect_uris: ["http://localhost:1/callback"],
      token_endpoint_auth_method: "none",
      ...input,
    }),
  });
  return { status: response.status, body: await response.json() };
}

describe("client registration", () => {
  it("leaves out the addresses a client did not give", async () => {
    // The MCP client refuses a whole answer that holds an empty `client_uri`.
    const { status, body } = await register({});
    expect(status).toBe(201);
    expect(body.client_name).toBe("Test app");
    expect(body).not.toHaveProperty("client_uri");
    expect(body).not.toHaveProperty("logo_uri");
  });

  it("returns the addresses it was given", async () => {
    const { body } = await register({
      client_uri: "https://example.com/app",
      logo_uri: "https://example.com/logo.png",
    });
    expect(body.client_uri).toBe("https://example.com/app");
    expect(body.logo_uri).toBe("https://example.com/logo.png");
  });
});

describe("a PATCH of a post", () => {
  const patch = (query: string, body: Record<string, unknown>) =>
    fetch(`${fake.url}/rest/v1/blogs?${query}`, {
      method: "PATCH",
      headers: {
        apikey: fake.anonKey,
        authorization: `Bearer ${fake.issueSession(fake.users.admin).access_token}`,
        "content-type": "application/json",
        prefer: "return=representation",
      },
      body: JSON.stringify(body),
    });

  it("that matches no row is no unique violation, even with the slug the row holds", async () => {
    // An old tab writes with the version it loaded: no row has it any more, so
    // nothing is updated and nothing can clash. The site then reads the row and
    // answers 409.
    const row = seed("tests/stale-version", "Before");
    const response = await patch(
      `id=eq.${row.id}&updated_at=eq.2000-01-01T00:00:00%2B00:00&select=*`,
      { slug: "tests/stale-version", title: "After" },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
    expect(rowOf(row.id)?.title).toBe("Before");
  });

  it("that changes a row to the slug of another post is still a unique violation", async () => {
    const first = seed("tests/slug-one", "One");
    seed("tests/slug-two", "Two");
    const response = await patch(`id=eq.${first.id}&select=*`, { slug: "tests/slug-two" });
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("23505");
    expect(rowOf(first.id)?.slug).toBe("tests/slug-one");
  });
});

describe("the views of the posts", () => {
  const rpc = (name: string, token: string, body: Record<string, unknown> = {}) =>
    fetch(`${fake.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: fake.anonKey,
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const tokenOf = (user: "admin" | "other") => fake.issueSession(fake.users[user]).access_token;

  it("are counted for a published post only, and read by the admin only", async () => {
    fake.seedBlog({ slug: "tests/read", title: "Read", is_published: true });
    fake.seedBlog({ slug: "tests/draft", title: "Draft", is_published: false });
    const count = async (slug: string) =>
      (await rpc("record_post_view", fake.anonKey, { post_slug: slug, view_source: "ai" })).json();
    expect(await count("tests/read")).toBe(true);
    expect(await count("tests/draft")).toBe(false);

    const report = await (await rpc("post_view_report", tokenOf("admin"))).json();
    expect(report.totals).toEqual([{ slug: "tests/read", views: 1 }]);
    expect(report.days).toMatchObject([{ slug: "tests/read", source: "ai", views: 1 }]);
    expect((await (await rpc("post_view_report", tokenOf("other"))).json()).totals).toEqual([]);
    expect((await rpc("post_view_report", fake.anonKey)).status).toBe(401);
  });

  it("have one lifetime total per post, whatever the hour and the source", async () => {
    fake.seedViews([
      { slug: "tests/a", hour: "2026-12-28T01:00:00.000Z", source: "direct", views: 1200 },
      { slug: "tests/a", hour: "2026-12-29T01:00:00.000Z", source: "search", views: 34 },
      { slug: "tests/b", hour: "2026-12-29T01:00:00.000Z", source: "search", views: 5 },
    ]);
    const { totals } = await (await rpc("post_view_report", tokenOf("admin"))).json();
    // The views of the tests before this one are still there.
    const mine = (row: { slug: string }) => ["tests/a", "tests/b"].includes(row.slug);
    expect(totals.filter(mine)).toEqual([
      { slug: "tests/a", views: 1234 },
      { slug: "tests/b", views: 5 },
    ]);
  });

  it("and their likes are kept by id, so one can be taken back and not sent twice", async () => {
    fake.seedBlog({ slug: "tests/liked", title: "Liked", is_published: true });
    const [mine, other] = [crypto.randomUUID(), crypto.randomUUID()];
    const set = async (post_slug: string, like_id: string, liked: boolean) =>
      (await rpc("set_post_like", fake.anonKey, { post_slug, like_id, liked })).json();
    expect(await set("tests/liked", mine, true)).toBe(true);
    expect(await set("tests/liked", mine, true)).toBe(true);
    expect(await set("tests/liked", other, true)).toBe(true);
    expect(await set("tests/nothing-here", mine, true)).toBe(false);

    const likes = async (user: "admin" | "other") =>
      (await (await rpc("post_like_report", tokenOf(user))).json()).totals;
    expect(await likes("admin")).toEqual([
      { slug: "tests/liked", likes: 1 },
      { slug: "tests/liked", likes: 1 },
    ]);
    expect(await set("tests/liked", other, false)).toBe(true);
    expect(await likes("admin")).toEqual([{ slug: "tests/liked", likes: 1 }]);
    expect(await likes("other")).toEqual([]);
    expect((await rpc("post_like_report", fake.anonKey)).status).toBe(401);
  });

  it("answers for a function that is not there as the real API does", async () => {
    const response = await rpc("increment_views", fake.anonKey);
    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe("PGRST202");
  });
});

describe("an upload to blog-images", () => {
  const BYTES = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00, 0xff]);
  const upload = (name: string, token = fake.issueSession(fake.users.admin).access_token) => {
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", new Blob([BYTES], { type: "image/gif" }), "a.gif");
    return fetch(`${fake.url}/storage/v1/object/blog-images/${name}`, {
      method: "POST",
      headers: { apikey: fake.anonKey, authorization: `Bearer ${token}` },
      body: form,
    });
  };
  const publicAddress = (name: string) => `${fake.url}/storage/v1/object/public/blog-images/${name}`;

  it("is then served byte for byte at its public address", async () => {
    expect((await upload("one.gif")).status).toBe(200);
    const served = await fetch(publicAddress("one.gif"));
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/gif");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(BYTES);
  });

  it("is refused without a signed-in user", async () => {
    expect((await upload("anon.gif", fake.anonKey)).status).toBe(403);
    expect((await fetch(publicAddress("anon.gif"))).status).toBe(404);
  });

  it("fails once when a step asks for it, and stores nothing", async () => {
    fake.failNextUpload();
    expect((await upload("two.gif")).status).toBe(500);
    expect((await fetch(publicAddress("two.gif"))).status).toBe(404);
    expect((await upload("two.gif")).status).toBe(200);
  });
});

describe("the format column", () => {
  it("is normal for a seeded post, and keeps html when given", () => {
    const plain = seed("tests/format-plain", "Plain");
    const html = fake.seedBlog({ slug: "tests/format-html", title: "Html", format: "html" }) as Row;
    expect(fake.blog(plain.id)).toMatchObject({ format: "normal" });
    expect(fake.blog(html.id)).toMatchObject({ format: "html" });
  });
});
