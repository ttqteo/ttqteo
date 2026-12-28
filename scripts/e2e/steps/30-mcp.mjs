// The MCP endpoint, driven by the real client from @modelcontextprotocol/client
// the way Claude Code drives it: no token, 401, register, the browser opens the
// Allow page, press Allow, exchange the code, call the tools. The site is the
// built one, the database is the fake, and the browser is a real one.
//
// The client connects through `ctx.baseUrl` (localhost), so the resource address
// in the metadata is the address the client used. The app's own callback address
// is answered by the browser context, as 10-consent.mjs does.
//
// Texts that a step writes are ASCII and unique to the step, so a row's HTML can
// be searched for them whatever markup the editor wraps them in.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport, UnauthorizedError } from "@modelcontextprotocol/client";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");

// Where the fake app (Claude Code) asks to be sent back. Nothing listens there:
// the step answers it itself, see `answerApp`.
const APP = "http://localhost:53682";
const APP_CALLBACK = `${APP}/callback`;

const TOOLS = ["create_draft", "get_post", "list_posts", "publish_post", "unpublish_post", "update_post"];

/** The editor waits this long after the last change before it saves. */
const AUTOSAVE_MS = 5000;
const QUIET_MS = AUTOSAVE_MS + 2500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check, what, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

const googleButton = (page) => page.getByRole("button", { name: /Continue with Google/i });
const allowButton = (page) => page.getByRole("button", { name: "Cho phép", exact: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const noticeOf = (page) =>
  page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Tải lại trang" }) });

// ------------------------------------------------------------- the browser

/** Answers the app's address inside the browser and returns the addresses it was asked for. */
async function answerApp(ctx) {
  const hits = [];
  await ctx.context.route(`${APP}/**`, (route) => {
    hits.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>app</title><p>The app has its answer.</p>",
    });
  });
  return hits;
}

/**
 * A press before React has hydrated the button is lost, so wait until the
 * button carries React's own mark of a hydrated node.
 */
async function hydrated(button) {
  await button.waitFor();
  await button.evaluate(
    (node) =>
      new Promise((resolve, reject) => {
        const deadline = Date.now() + 10_000;
        const check = () => {
          if (Object.keys(node).some((key) => key.startsWith("__reactProps$"))) return resolve();
          if (Date.now() > deadline) return reject(new Error("the button was never hydrated"));
          setTimeout(check, 50);
        };
        check();
      }),
  );
}

/**
 * What the owner does in the browser that Claude Code opened: the address goes
 * to the login server, which sends the browser to the Allow page; log in with
 * Google when nobody is, then press Allow. Returns the address the browser was
 * sent back to, with the code in it.
 */
async function allowInBrowser(ctx, authorizationUrl, { google = false, shots = false } = {}) {
  const { page } = ctx;
  const hits = await answerApp(ctx);
  await page.goto(authorizationUrl.toString());

  if (google) {
    await hydrated(googleButton(page));
    if (shots) await ctx.shot("allow-page-asks-for-google-login");
    await googleButton(page).click();
  }
  await allowButton(page).waitFor();
  assert.equal(new URL(page.url()).pathname, "/oauth/consent");
  assert.equal(await page.getByTestId("client-name").textContent(), "Claude Code");
  if (shots) await ctx.shot("allow-page-before-the-press");

  await hydrated(allowButton(page));
  await allowButton(page).click();
  await page.waitForURL((url) => url.origin === APP);
  assert.equal(hits.length, 1, "the browser must reach the app's address once");
  if (shots) await ctx.shot("browser-at-the-app-address-with-a-code");
  return page.url();
}

// ----------------------------------------------------------- the MCP client

/** What Claude Code keeps between its two halves of a login, in memory. */
function memoryProvider() {
  const state = {
    clientInformation: undefined,
    tokens: undefined,
    verifier: undefined,
    discovery: undefined,
    authorizationUrl: undefined,
    oauthState: randomBytes(8).toString("hex"),
  };
  const provider = {
    get redirectUrl() {
      return APP_CALLBACK;
    },
    get clientMetadata() {
      return {
        client_name: "Claude Code",
        redirect_uris: [APP_CALLBACK],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      };
    },
    state: () => state.oauthState,
    clientInformation: () => state.clientInformation,
    saveClientInformation: (information) => {
      state.clientInformation = information;
    },
    tokens: () => state.tokens,
    saveTokens: (tokens) => {
      state.tokens = tokens;
    },
    redirectToAuthorization: (url) => {
      state.authorizationUrl = url;
    },
    saveCodeVerifier: (verifier) => {
      state.verifier = verifier;
    },
    codeVerifier: () => {
      if (!state.verifier) throw new Error("no code verifier was saved");
      return state.verifier;
    },
    // Kept beside the verifier, as the SDK asks: it checks on the way back that the
    // code comes from the login server it started with.
    saveDiscoveryState: (discovery) => {
      state.discovery = discovery;
    },
    discoveryState: () => state.discovery,
  };
  return { provider, state };
}

const newClient = () => new Client({ name: "e2e-claude-code", version: "1.0.0" });
const mcpUrlOf = (ctx) => new URL(`${ctx.baseUrl}/api/mcp`);

/** The first half: no token, so the endpoint answers 401 and the client prepares a login. */
async function startLogin(ctx) {
  const { provider, state } = memoryProvider();
  const transport = new StreamableHTTPClientTransport(mcpUrlOf(ctx), { authProvider: provider });
  const client = newClient();
  await assert.rejects(client.connect(transport), (error) => {
    assert.ok(
      error instanceof UnauthorizedError,
      `a client without a token must be told to log in, got ${error?.name}: ${error?.message} ${JSON.stringify(error?.data ?? null)}`,
    );
    return true;
  });
  await client.close().catch(() => {});
  assert.ok(state.authorizationUrl, "the client never asked to open the browser");
  return { provider, state, transport };
}

/** The second half: the code from the browser becomes a token, and the client connects with it. */
async function finishLogin(ctx, login, callbackUrl) {
  const back = new URL(callbackUrl);
  assert.equal(`${back.origin}${back.pathname}`, APP_CALLBACK);
  assert.equal(back.searchParams.get("state"), login.state.oauthState, "the state must come back as it went out");
  assert.ok(back.searchParams.get("code"), "the app must get a code");
  assert.equal(back.searchParams.get("error"), null);
  await login.transport.finishAuth(back.searchParams);
  assert.ok(login.state.tokens?.access_token, "the code did not become a token");

  const transport = new StreamableHTTPClientTransport(mcpUrlOf(ctx), { authProvider: login.provider });
  const client = newClient();
  await client.connect(transport);
  return client;
}

/** A client that is logged in as the admin, through the whole OAuth flow. */
async function loginAsClaude(ctx, options = {}) {
  if (!options.google) await ctx.login.asAdmin();
  const login = await startLogin(ctx);
  const callback = await allowInBrowser(ctx, login.state.authorizationUrl, options);
  const client = await finishLogin(ctx, login, callback);
  return { client, login };
}

/** One tool call. A tool error comes back as `isError`, a success as its JSON in `value`. */
async function callTool(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n");
  const isError = result.isError === true;
  return { isError, text, value: isError ? null : JSON.parse(text) };
}

/** A tool call that must work. */
async function mustCall(client, name, args) {
  const result = await callTool(client, name, args);
  assert.ok(!result.isError, `${name} failed: ${result.text}`);
  return result.value;
}

// --------------------------------------------------------------- the editor

/** The writes the page sends to /api/posts, as the browser made them, and what the site answered. */
function trackSaves(page) {
  const sent = [];
  const byRequest = new Map();
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/posts") || request.method() === "GET") return;
    let body = {};
    try {
      body = JSON.parse(request.postData() ?? "{}");
    } catch {
      // not JSON: leave the body empty
    }
    const entry = { method: request.method(), path: pathname, body, status: null, answer: null };
    byRequest.set(request, entry);
    sent.push(entry);
  });
  page.on("response", async (response) => {
    const entry = byRequest.get(response.request());
    if (!entry) return;
    let answer = null;
    try {
      answer = await response.json();
    } catch {
      // no body, or the page moved on
    }
    // Both at once: a step that sees the status can read the answer too.
    entry.answer = answer;
    entry.status = response.status();
  });
  return sent;
}

async function openEditor(ctx, editUrl) {
  await ctx.page.goto(editUrl);
  await ctx.page.locator(".ProseMirror").waitFor();
  return trackSaves(ctx.page);
}

async function typeInEditor(page, text) {
  const editor = page.locator(".ProseMirror");
  // Near the top left, then to the end of the post, so the text is appended.
  await editor.click({ position: { x: 40, y: 20 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

// ------------------------------------------------------------ the public site

const pageOf = (ctx, slug) => `${ctx.baseUrl}/blog/${slug}`;

/**
 * Waits until the site has stopped asking the table. A visit sets off more than
 * its own page: the links on it are prefetched, and a prefetched page that is
 * stale renders again. Next stores a render with the time it finished, so a
 * render that is still running when `revalidatePath` is called can come out of
 * it as fresh, with the old list in it, and /blog then shows an unpublished post
 * until its timer runs out. The step lets such renders end before it writes.
 */
async function settle(ctx, quietMs = 800, timeoutMs = 15_000) {
  await ctx.page.waitForLoadState("networkidle").catch(() => {});
  const deadline = Date.now() + timeoutMs;
  let seen = ctx.fake.requests().length;
  let quietSince = Date.now();
  while (Date.now() - quietSince < quietMs) {
    if (Date.now() > deadline) throw new Error("the site never stopped asking the table");
    await sleep(100);
    const now = ctx.fake.requests().length;
    if (now !== seen) {
      seen = now;
      quietSince = Date.now();
    }
  }
}

/** The first visit of a page that must show the post: a 200 with the post's title as the heading. */
async function expectLivePage(ctx, url, title) {
  const response = await ctx.page.goto(url);
  assert.equal(response.status(), 200, `${url} must be live on the first visit`);
  await ctx.page.getByRole("heading", { level: 1, name: title }).waitFor();
}

/**
 * The first visit of a page that must not exist. The site answers every unknown
 * /blog/... address with its 404 page and a `noindex` meta under HTTP 200 (the
 * page streams behind a loading state), so this checks what a reader and a
 * search engine see: the 404 page, no post, and the request not to index it.
 */
async function expectNoPage(ctx, url, what) {
  const { page } = ctx;
  await page.goto(url);
  await page.getByRole("heading", { level: 1, name: "Not found", exact: true }).waitFor();
  // The 404 page's own title is the only h1: a post on the page would add its own.
  assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1, `${what}: no post may be shown`);
  const robots = await page.locator('meta[name="robots"]').first().getAttribute("content");
  assert.match(robots ?? "", /noindex/, `${what}: the 404 page must ask not to be indexed`);
}

// -------------------------------------------------------------- the build

/** The files that the built `/api/mcp` function is traced to need, as absolute paths. */
function tracedFiles() {
  const nft = path.join(root, ".next", "server", "app", "api", "mcp", "route.js.nft.json");
  const { files } = JSON.parse(fs.readFileSync(nft, "utf8"));
  return new Set(files.map((file) => path.resolve(path.dirname(nft), file)));
}

/** The MDX posts whose slugs `listMdxSlugs` reads: every .mdx under contents/blogs that does not start with `_`. */
function mdxPosts() {
  const base = path.join(root, "contents", "blogs");
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith(".mdx") && !entry.name.startsWith("_")) found.push(file);
    }
  };
  walk(base);
  return found.map((file) => ({
    file,
    slug: path.relative(base, file).replace(/\\/g, "/").replace(/\.mdx$/, ""),
  }));
}

// ---------------------------------------------------------------- the posts

/** Every kind of block that the spec lists, in Markdown. It ends in a paragraph, so typing at the end lands in text. */
const EVERY_BLOCK = [
  "## First heading",
  "",
  "A paragraph with **bold**, *italic*, ~~strike~~, `inline code` and a [link](https://example.com/e2e).",
  "",
  "### Second heading",
  "",
  "- bullet one",
  "  - nested bullet",
  "- bullet two",
  "",
  "1. step one",
  "2. step two",
  "",
  "- [x] a task that is done",
  "- [ ] a task that is open",
  "",
  "| Name | Value |",
  "| --- | --- |",
  "| alpha | 1 |",
  "| beta | 2 |",
  "",
  "```ts",
  "const answer: number = 42;",
  "```",
  "",
  "```mermaid",
  "graph TD",
  "  A[Claude] --> B[Post]",
  "```",
  "",
  "> A quote from somewhere.",
  "",
  "> [!WARNING]",
  "> A callout from the alert syntax.",
  "",
  "![A nebula](/nebula.png)",
  "",
  "A closing paragraph.",
].join("\n");

export const steps = [
  {
    name: "mcp-login",
    async run(ctx) {
      const { fake, users, baseUrl } = ctx;
      const mcpUrl = `${baseUrl}/api/mcp`;

      // The endpoint without a token: 401, and the metadata says where to log in.
      const bare = await fetch(mcpUrl, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: "{}",
      });
      assert.equal(bare.status, 401);
      const challenge = bare.headers.get("www-authenticate") ?? "";
      assert.ok(
        challenge.includes(`resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/api/mcp"`),
        `the 401 must point to the metadata: ${challenge}`,
      );
      assert.match(challenge, /scope="email"/);

      // The resource in the metadata is the address the client is about to use.
      for (const suffix of ["/api/mcp", ""]) {
        const response = await fetch(`${baseUrl}/.well-known/oauth-protected-resource${suffix}`);
        assert.equal(response.status, 200, `metadata at ${suffix || "the root"}`);
        const metadata = await response.json();
        assert.equal(metadata.resource, mcpUrl);
        assert.deepEqual(metadata.authorization_servers, [`${fake.url}/auth/v1`]);
        assert.deepEqual(metadata.scopes_supported, ["email"]);
      }

      // Nobody is logged in: the whole flow, Google login included.
      await ctx.login.asNobody();
      const login = await startLogin(ctx);
      const registrations = fake.requests({ prefix: "/auth/v1/oauth/clients/register", method: "POST" });
      assert.equal(registrations.length, 1, "the client registers once");
      assert.equal(registrations[0].body.client_name, "Claude Code");
      assert.deepEqual(registrations[0].body.redirect_uris, [APP_CALLBACK]);
      assert.deepEqual(fake.oauth.requests(), [], "no login request exists before the browser opens");

      const callback = await allowInBrowser(ctx, login.state.authorizationUrl, { google: true, shots: true });
      const asked = fake.oauth.requests();
      assert.equal(asked.length, 1);
      assert.equal(asked[0].resource, mcpUrl, "the login asks for the resource the client used");
      assert.equal(asked[0].scope, "email");
      assert.equal(asked[0].status, "approved");
      assert.equal(asked[0].user_id, users.admin.id);

      const client = await finishLogin(ctx, login, callback);
      try {
        assert.equal(fake.oauth.request(asked[0].id).status, "used", "the code is used once, for the token");

        const { tools } = await client.listTools();
        assert.deepEqual(tools.map((tool) => tool.name).sort(), TOOLS);
        await ctx.shot("browser-after-the-login-and-six-tools-listed");

        // Every tool call is a call as the admin, from the OAuth client's token.
        const { posts } = await mustCall(client, "list_posts");
        const baseline = posts.find((post) => post.title === fake.baseline.blogs[0].title);
        assert.ok(baseline, "list_posts must list the baseline post");
        assert.ok(!("content" in baseline), "the list holds no content");
        const clientId = login.state.clientInformation.client_id;
        const asClient = fake
          .requests({ prefix: "/auth/v1/user" })
          .filter((r) => r.auth.kind === "user" && r.auth.clientId === clientId);
        assert.ok(asClient.length > 0, "the endpoint never asked who the OAuth client's token belongs to");
        assert.ok(asClient.every((r) => r.auth.email === users.admin.email && r.auth.admin));
        const reads = fake
          .requests({ prefix: "/rest/v1/blogs", method: "GET" })
          .filter((r) => r.auth.kind === "user" && r.auth.clientId === clientId);
        assert.ok(reads.length > 0, "the tool must read the table with the client's own token");

        // No token reaches the site's log.
        const log = ctx.siteLog();
        assert.ok(!log.includes(login.state.tokens.access_token), "the access token is in the site log");
        assert.ok(!log.includes(login.state.tokens.refresh_token), "the refresh token is in the site log");
      } finally {
        await client.close().catch(() => {});
      }
    },
  },

  {
    name: "mcp-draft-in-editor",
    async run(ctx) {
      const { page, baseUrl, fake, users } = ctx;
      const { client } = await loginAsClaude(ctx);
      try {
        const created = await mustCall(client, "create_draft", {
          title: "E2E MCP every block",
          slug: "2026/12/16/e2e-mcp-every-block",
          description: "A draft with every block type.",
          tags: ["e2e", "mcp"],
          markdown: EVERY_BLOCK,
        });
        assert.equal(created.is_published, false, "create_draft must make a draft");
        assert.equal(created.edit_url, `${baseUrl}/admin/edit/${created.id}`);
        assert.ok(
          created.warnings.some((warning) => /task list/i.test(warning)),
          `the task list must bring a warning: ${JSON.stringify(created.warnings)}`,
        );

        const row = fake.blog(created.id);
        assert.equal(row.is_published, false);
        assert.equal(row.author_id, users.admin.id, "the draft belongs to the caller");
        assert.equal(row.tags, "e2e, mcp");
        assert.equal(row.updated_at, created.updated_at);
        for (const part of [
          "<h2",
          "<h3",
          "<strong>",
          "<em>",
          "<s>",
          "<code>",
          "<a ",
          "<ul>",
          "<ol>",
          "<table",
          'class="language-ts"',
          'class="language-mermaid"',
          "<blockquote>",
          'data-callout="warning"',
          "<img",
        ]) {
          assert.ok(row.content.includes(part), `the stored HTML has no ${part}`);
        }
        const before = row.content;

        // The link Claude got opens the post in /admin, with every block in place.
        const sent = await openEditor(ctx, created.edit_url);
        const editor = page.locator(".ProseMirror");
        await editor.locator("h2").first().waitFor();
        await editor.locator("table").waitFor();
        await editor.locator("img").waitFor();
        await editor.locator('[data-callout="warning"]').waitFor();
        assert.ok(await editor.locator("pre code").count() >= 2, "both code blocks must open");
        await editor.getByText("A closing paragraph.").waitFor();
        await ctx.shot("every-block-open-in-the-editor");

        // A small change, taken back, and a save: the editor writes the same HTML.
        await typeInEditor(page, "x");
        await page.keyboard.press("Backspace");
        await editor.getByText("A closing paragraph.", { exact: true }).waitFor();
        await button(page, "Save Draft").click();
        await until(() => sent.length >= 1, "the save to leave the browser");
        await until(() => fake.blog(created.id).updated_at !== created.updated_at, "the save to land");

        assert.equal(sent[0].method, "PUT");
        assert.equal(sent[0].body.expected_updated_at, created.updated_at, "the editor sends the version it loaded");
        assert.equal(sent[0].body.content, before, "the editor wrote different HTML than it was given");
        assert.equal(fake.blog(created.id).content, before, "the stored HTML changed by a save with no change");
        assert.equal(fake.blog(created.id).is_published, false);
        await ctx.shot("saved-again-with-the-same-html");
      } finally {
        await client.close().catch(() => {});
      }
    },
  },

  {
    name: "mcp-publish-live",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const { client } = await loginAsClaude(ctx);
      try {
        const slug = "2026/12/16/e2e-mcp-live";
        const title = "E2E MCP live post";
        const address = pageOf(ctx, slug);
        const created = await mustCall(client, "create_draft", {
          title,
          slug,
          markdown: "The first version says alpha.",
        });
        assert.equal(created.url, address, "the public link must be the page's address");

        // A draft has no page. The visit is cached as the 404 page, so what follows
        // also shows that a write refreshes it.
        await expectNoPage(ctx, address, "a draft");
        await ctx.shot("draft-page-is-404");

        // After publish, the first visit shows it, and the list does too.
        await settle(ctx);
        const published = await mustCall(client, "publish_post", { post: created.slug });
        assert.equal(published.is_published, true);
        assert.equal(published.previous.is_published, false);
        await expectLivePage(ctx, address, title);
        await page.getByText("The first version says alpha.").first().waitFor();
        await ctx.shot("published-page-first-visit");
        await page.goto(`${baseUrl}/blog`);
        await page.getByText(title).first().waitFor();
        await ctx.shot("blog-lists-the-published-post");

        // After an update, the first visit shows the new text.
        await settle(ctx);
        const updated = await mustCall(client, "update_post", {
          post: created.slug,
          markdown: "The second version says beta.",
          expected_updated_at: published.updated_at,
        });
        assert.equal(updated.is_published, true, "an update must not change the published state");
        await expectLivePage(ctx, address, title);
        await page.getByText("The second version says beta.").first().waitFor();
        assert.equal(await page.getByText("alpha").count(), 0, "the old text must be gone");
        await ctx.shot("updated-page-first-visit");

        // After unpublish it is a 404 again, and the list drops it.
        await settle(ctx);
        const unpublished = await mustCall(client, "unpublish_post", { post: created.slug });
        assert.equal(unpublished.is_published, false);
        await expectNoPage(ctx, address, "an unpublished post");
        await page.goto(`${baseUrl}/blog`);
        await page.getByText("E2E baseline post").first().waitFor();
        const served = await fetch(`${baseUrl}/blog`);
        const servedHtml = await served.text();
        const trail = fake
          .requests({ prefix: "/rest/v1/blogs" })
          .map((r) => `#${r.n} ${r.method} ${r.auth.kind} ${decodeURIComponent(r.query).slice(0, 90)} -> ${r.status}`);
        assert.ok(
          !servedHtml.includes(title),
          `the server's /blog must drop an unpublished post (x-nextjs-cache ${served.headers.get("x-nextjs-cache")}). Table calls:\n${trail.join("\n")}`,
        );
        assert.equal(
          await page.getByText(title).count(),
          0,
          `the browser's /blog lists an unpublished post that the server dropped (cache-control ${served.headers.get("cache-control")})`,
        );
        await ctx.shot("unpublished-page-is-404-again");

        // The text was kept the whole time.
        assert.ok(fake.blog(created.id).content.includes("The second version says beta."));
      } finally {
        await client.close().catch(() => {});
      }
    },
  },

  {
    name: "mcp-html-post",
    async run(ctx) {
      const { page, fake } = ctx;
      const { client } = await loginAsClaude(ctx);
      try {
        const title = "E2E MCP HTML post";
        const slug = "2026/12/28/e2e-mcp-html-post";
        // A doctype, a style, a script and a CRLF: all of it must be stored as sent.
        const html = [
          "<!doctype html>\r",
          '<html lang="en">',
          '<head><meta name="viewport" content="width=device-width, initial-scale=1">',
          "<style>h1 { color: rebeccapurple }</style></head>",
          "<body>",
          "<h1>E2E HTML heading</h1>",
          '<p id="out">before the script</p>',
          '<script>document.getElementById("out").textContent = "written by the first script";</script>',
          "</body>",
          "</html>",
        ].join("\n");

        const created = await mustCall(client, "create_draft", { title, slug, html });
        assert.equal(created.format, "html");
        assert.equal(created.is_published, false);
        assert.equal(fake.blog(created.id).format, "html");
        assert.equal(fake.blog(created.id).content, html, "the draft must hold the text exactly as sent");

        const updated = await mustCall(client, "update_post", {
          post: created.id,
          replacements: [{ old_text: "the first script", new_text: "the changed script" }],
        });
        const changed = html.replace("the first script", "the changed script");
        assert.equal(updated.previous.replacements, html);
        assert.equal(fake.blog(created.id).content, changed, "a replacement must change nothing else");

        const refused = await callTool(client, "update_post", { post: created.id, markdown: "Plain text." });
        assert.equal(refused.isError, true);
        assert.match(refused.text, /HTML post/);
        assert.equal(fake.blog(created.id).content, changed, "refused Markdown must write nothing");

        const published = await mustCall(client, "publish_post", { post: created.id });
        assert.equal(published.format, "html");
        assert.equal(published.is_published, true);
        assert.equal(fake.blog(created.id).content, changed);
        const { posts } = await mustCall(client, "list_posts");
        assert.equal(posts.find((post) => post.id === created.id)?.format, "html");

        await page.goto(published.url);
        const frame = page.frameLocator(`iframe[title="${title}"]`);
        await frame.getByText("written by the changed script").waitFor();
        await ctx.shot("published-html-post-written-by-claude");
      } finally {
        await client.close().catch(() => {});
      }
    },
  },

  {
    name: "mcp-old-tab",
    async run(ctx) {
      const { page, fake } = ctx;
      const { client } = await loginAsClaude(ctx);
      try {
        const created = await mustCall(client, "create_draft", {
          title: "E2E MCP old tab",
          slug: "2026/12/16/e2e-mcp-old-tab",
          markdown: "The text before Claude changed it.",
        });

        // The owner has the draft open in /admin.
        const sent = await openEditor(ctx, created.edit_url);
        await page.locator(".ProseMirror").getByText("The text before Claude changed it.").waitFor();

        // Claude rewrites it and publishes it behind the open tab.
        await mustCall(client, "update_post", {
          post: created.id,
          markdown: "Claude rewrote this text.",
        });
        const published = await mustCall(client, "publish_post", { post: created.id });
        assert.equal(published.is_published, true);

        // Typing in the old tab brings up the notice, and the tab writes nothing.
        await typeInEditor(page, " Typed in the old tab.");
        await until(() => sent.length >= 1 && sent[0].status !== null, "the old tab's autosave to be answered");
        assert.equal(sent[0].status, 409, `the old tab's save must get a 409: ${JSON.stringify(sent[0])}`);
        assert.equal(sent[0].answer?.code, "changed_elsewhere");
        await noticeOf(page).waitFor();
        await ctx.shot("old-tab-notice-after-claude-wrote");

        const after = fake.blog(created.id);
        assert.ok(after.content.includes("Claude rewrote this text."), "the row must keep Claude's text");
        assert.ok(!after.content.includes("Typed in the old tab."), "the old tab must not overwrite the row");
        assert.equal(after.is_published, true, "the post must stay published");
        assert.equal(after.updated_at, published.updated_at);
        assert.equal(sent.length, 1, "only the autosave that got the 409 was sent");
        assert.equal(sent[0].body.expected_updated_at, created.updated_at);

        // Nothing more is sent, however long the tab goes on.
        await typeInEditor(page, " More typing.");
        await sleep(QUIET_MS);
        assert.equal(sent.length, 1, "no autosave after the notice");
        const later = fake.blog(created.id);
        assert.ok(later.content.includes("Claude rewrote this text."));
        assert.equal(later.is_published, true);
        assert.equal(later.updated_at, published.updated_at);
        await ctx.shot("old-tab-wrote-nothing");
      } finally {
        await client.close().catch(() => {});
      }
    },
  },

  {
    name: "mcp-not-admin",
    async run(ctx) {
      const { fake, users, baseUrl } = ctx;
      const mcpUrl = `${baseUrl}/api/mcp`;
      const draft = fake.seedBlog({
        slug: "2026/12/16/e2e-mcp-not-admin",
        title: "E2E MCP not admin",
        content: "<p>Nobody else may change this.</p>",
        is_published: false,
      });
      const rowsBefore = fake.blogs();
      const writes = () => fake.requests({ prefix: "/rest/v1/blogs" }).filter((r) => r.method !== "GET");

      const post = (token, body, headers = {}) =>
        fetch(mcpUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...headers,
          },
          body: JSON.stringify(body),
        });
      const createCall = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "create_draft", arguments: { title: "Not allowed", slug: "e2e-not-allowed", markdown: "No." } },
      };

      // Another Google user: a real token of the fake, for a user who is not the admin.
      const other = fake.issueSession(users.other, { clientId: "e2e-other-client" });
      const refused = await post(other.access_token, createCall);
      assert.equal(refused.status, 403);
      const refusal = await refused.json();
      assert.equal(refusal.error, "forbidden");
      assert.match(refusal.error_description, /not the admin/);
      assert.ok(!JSON.stringify(refusal).includes(other.access_token), "the answer must not echo the token");

      // The real client cannot connect with it either.
      const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
        authProvider: { token: async () => other.access_token },
      });
      const client = newClient();
      await assert.rejects(
        client.connect(transport),
        (error) => /403/.test(String(error?.message ?? error)) || error?.status === 403 || error?.data?.status === 403,
        "a user who is not the admin must not connect",
      );
      await client.close().catch(() => {});

      // The admin account with a token that lacks the claim gets the 403 that names it.
      const noClaim = fake.issueSession(users.admin, { appMetadata: { provider: "google" } });
      const lacking = await post(noClaim.access_token, createCall);
      assert.equal(lacking.status, 403);
      assert.match((await lacking.json()).error_description, /app_metadata\.admin/);

      // A token that is not valid, and no token: 401 with the way to log in.
      const expired = fake.issueSession(users.admin, { expiresIn: -60 });
      for (const token of [expired.access_token, "not-a-token", null]) {
        const response = await post(token, createCall);
        assert.equal(response.status, 401);
        assert.match(response.headers.get("www-authenticate") ?? "", /resource_metadata=/);
      }

      // None of it wrote a row, or even asked for one.
      assert.deepEqual(fake.blogs(), rowsBefore, "no row may change");
      assert.deepEqual(writes(), [], "no write may reach the table");
      assert.equal(fake.blog(draft.id).content, "<p>Nobody else may change this.</p>");
      assert.deepEqual(
        fake.requests({ prefix: "/rest/v1/blogs" }),
        [],
        "a refused caller must not cause any query on the table",
      );
    },
  },

  {
    name: "mcp-slug-owned-by-mdx",
    async run(ctx) {
      const { fake } = ctx;

      // The slug check reads contents/blogs. On Vercel the function only has the
      // files that the build traced to it, so the build must list them.
      const traced = tracedFiles();
      const posts = mdxPosts();
      assert.ok(posts.length > 0, "contents/blogs holds no MDX post to check against");
      const missing = posts.filter((post) => !traced.has(post.file)).map((post) => post.slug);
      assert.deepEqual(missing, [], "the built /api/mcp function does not list these MDX posts in its trace");

      // And the check works in the built site: an MDX post owns its slug.
      const { client } = await loginAsClaude(ctx);
      try {
        const owned = posts[0];
        const refused = await callTool(client, "create_draft", {
          title: "E2E takes an MDX slug",
          slug: owned.slug,
          markdown: "This must not be stored.",
        });
        assert.equal(refused.isError, true);
        assert.match(refused.text, /MDX post/);
        assert.equal(
          fake.blogs().filter((row) => row.slug === owned.slug).length,
          0,
          "no row may take the slug of an MDX post",
        );
      } finally {
        await client.close().catch(() => {});
      }
    },
  },
];
