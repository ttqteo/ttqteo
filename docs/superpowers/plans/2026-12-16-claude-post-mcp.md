# Write posts from Claude Code with MCP

**Goal:** The site owner logs in from Claude Code with Google, then writes, edits and publishes posts through an MCP endpoint on
the site, and an old `/admin` tab can no longer overwrite them.

**Spec:** `docs/superpowers/specs/2026-12-16-claude-post-mcp-build-design.md`
**Setup:** `CI=1 pnpm install --frozen-lockfile --prefer-offline`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Verify:** `{ [ -n "$ARC_VERIFY_CHANGED" ] && ! grep -qx pnpm-lock.yaml "$ARC_VERIFY_CHANGED" || CI=1 pnpm install --frozen-lockfile --prefer-offline; } && CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4`
**Final:** `node scripts/e2e/run.mjs`

Verify installs only when a merge changed the lockfile, and in the final stage, so a tree made before Task 1 landed still gets
the new packages.

## Rules for every task

- Read the page for what you use in `node_modules/next/dist/docs/` before writing Next.js code.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. Use `node node_modules/next/dist/bin/next build`.
  Never push, deploy, or write to the real Supabase project.
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
- Do not touch `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `tailwind.config.ts` or `.gitignore`: the owner has
  uncommitted edits to them. New UI uses Tailwind classes in `.tsx` files.
- Never commit `AGENTS.md` or `CLAUDE.md` if `next dev` writes them. No new secret, and nothing new in `.env`.
- UI text is Vietnamese, as in the rest of `/admin`. No em dashes in any text or comment you write.
- Never log a token. Commit messages carry no attribution trailer.
- `vitest.config.ts` runs tests in happy-dom. A test that calls a route handler or a Server Action starts with
  `// @vitest-environment node`, as `tests/proxy.test.ts` does.
- Each listed scenario step takes a screenshot of the state it names. Run only your own steps while you work
  (`node scripts/e2e/run.mjs --only <file prefix>`).

### Task 1: Add the packages
**Depends on:** none
**Model:** sonnet
**Files:** `package.json`, `pnpm-lock.yaml`

Add, and nothing else:

- dependencies: `@modelcontextprotocol/server` 2.5.0, `parse5` ^7.3.0 (the version already in the lockfile), `remark-parse`
  ^11.0.0, `unified` ^11.0.5
- devDependencies: `@modelcontextprotocol/client` 2.5.0, `playwright-core` (latest stable, not an alpha or beta),
  `@types/mdast` ^4

Acceptance:

- `CI=1 pnpm install --frozen-lockfile` passes on the committed lockfile.
- No package that was in the lockfile before changes its version.
- Each new package can be imported from the repo root with a one-line `node --input-type=module -e`.
- Check passes.

### Task 2: A scripted scenario of the built site
**Depends on:** Task 1 (uses `playwright-core`)
**Model:** sonnet
**Files:** `scripts/e2e/run.mjs`, `scripts/e2e/fake-supabase.mjs`, `scripts/e2e/steps/00-smoke.mjs`

The runner the Final line calls. Later tasks add their own files under `scripts/e2e/steps/`, so the runner finds step files by
itself and never needs an edit for a new one.

Runner, `scripts/e2e/run.mjs`:

- Starts the fake Supabase, builds the site with `next build`, starts it with `next start`, opens a browser, runs every step
  file in name order, stops everything it started, also when a step throws.
- Sets in the child's environment: `NEXT_PUBLIC_SUPABASE_URL` (the fake), `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ADMIN_EMAIL`
  (a made-up admin), an empty `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_TELEMETRY_DISABLED=1`. The process environment wins over
  `.env`, which is how the real project stays out of it.
- Uses free ports, chosen before the build because the Supabase address is baked into it. Several worktrees run this at the same
  time on one machine.
- Browser: installed Chrome, then Edge, then a Chromium that Playwright downloaded before. If none starts, exit 3 with the
  reason as the last line.
- `--only <prefix>` runs the step files whose name starts with the prefix. `--skip-build` reuses the last build and its
  Supabase port.
- A step file exports `steps`, an array of `{ name, run(ctx) }`. `ctx` gives: the page and its browser context, the site's base
  URL, `shot(name)` for a screenshot, a way to be logged in as the admin, as another Google user, or as nobody, and the fake's
  state to seed and read (rows of `blogs`, OAuth requests, and the requests it received). Each step starts from a fresh browser
  context and a reset fake.
- Writes the PNGs and `shots.json` to `ARC_FINAL_OUT`, or to a new temp folder when it is not set. A failed step saves a
  screenshot and the page's console errors, and the other steps still run. Exit 0 when all pass, 1 otherwise.

Fake, `scripts/e2e/fake-supabase.mjs`, only what the site and the MCP login call:

- Tables over `/rest/v1`: select, insert, update and delete on `blogs` with the filters, order, limit, `Prefer` and
  single-object `Accept` header that supabase-js sends; a unique slug (error code `23505`); `updated_at` returned in the
  database's own format with microseconds; the table policies (the public reads published rows, a token with
  `app_metadata.admin` true does everything, an update the policy hides changes zero rows). Other tables answer with an empty
  list.
- Auth over `/auth/v1`: the user behind a token, refresh, the PKCE exchange, and `authorize` for Google, which sends the browser
  straight back to `redirect_to` with a code.
- The OAuth server: its metadata, client registration, authorize (redirects to `<site>/oauth/consent?authorization_id=...`),
  read details, approve or deny, and the token exchange. It copies the behaviour in the spec's "Facts checked" list: reading ties
  the request to the user, an app the user already allowed is approved on read, a used or expired request is an error, and an
  unknown `Origin` is refused.

Step file `00-smoke.mjs`:

- `smoke-blog`: a seeded published post shows on `/blog` and on its own page.
- `smoke-admin`: `/admin` shows the Google button when logged out and the seeded draft when logged in as the admin.

Acceptance: `node scripts/e2e/run.mjs --only 00` passes twice in a row and leaves no process behind; a step made to fail on
purpose gives exit 1 and its screenshot; the fake received the `blogs` queries of the build and of the pages, and the built output
holds the fake's address and not the Supabase address from `.env`.

### Task 3: One write path for posts, and a safe PUT
**Depends on:** none
**Model:** sonnet
**Files:** `lib/post-store.ts`, `lib/post-store.test.ts`, `lib/public-cache.ts`, `app/api/posts/[id]/route.ts`, `app/api/posts/route.ts`, `tests/api-post-update.test.ts`

`lib/post-store.ts` is used by this route and by the MCP tools (Task 8):

```ts
export type PostRow = {
  id: string; slug: string; title: string; description: string | null; content: string | null;
  is_published: boolean; type: string; tags: string | null; guide_section: string | null;
  guide_order: number | null; created_at: string; updated_at: string; deleted_at: string | null;
};
export type PostPatch = Partial<Omit<PostRow, "id" | "created_at" | "updated_at">>;
export type PostWrite =
  | { status: "ok"; post: PostRow }
  | { status: "conflict"; updatedAt: string }
  | { status: "not_found" }
  | { status: "slug_taken" }
  | { status: "refused" }
  | { status: "error"; message: string };
export function updatePost(
  supabase: SupabaseClient, id: string, patch: PostPatch, expectedUpdatedAt?: string,
): Promise<PostWrite>;
```

- The version check is a filter on the same update statement. Pass the string on as it came, never through `Date`.
- It sets `updated_at` itself and writes only the keys that are in the patch.
- Zero rows changed: read the row again to tell apart `not_found`, `conflict` (another `updated_at`) and `refused` (the same
  one, so the table policy said no).

`lib/public-cache.ts` exports `refreshPublicPages()`, which is `revalidatePath("/", "layout")`.

`PUT /api/posts/[id]`:

- Writes only the fields the body has. `content: ""` still clears the content; a missing `content` leaves it alone.
- Body field `expected_updated_at: string`. A body with any of `title`, `slug`, `description`, `content`, `tags`, `type`,
  `guide_section` or `guide_order` needs it. `is_published` and `deleted_at` alone do not.
- Answers: 200 with the row; 409 `{ error, code: "changed_elsewhere", updated_at }`; 409 `{ error, code: "version_required" }`
  with a Vietnamese message to reload the tab; 404; 400 `{ code: "slug_taken" }`; 403 for `refused`; 500. A 409 always means
  "reload", so nothing else uses it.
- Drops the retries with fewer columns.
- Calls `refreshPublicPages()` after a good write when the post is live, or when the body had `is_published` or `deleted_at`.
  `DELETE` calls it too.

`POST /api/posts` calls `refreshPublicPages()` after a good insert with `is_published: true`: the editor's Publish button on a
new post goes there. Nothing else in `POST` changes; it already returns the row with its `updated_at`.

Acceptance, in `lib/post-store.test.ts` and `tests/api-post-update.test.ts`, against a small in-memory stand-in for the Supabase
client that applies the filters:

- `{ is_published: true }`, `{ is_published: false }` and `{ deleted_at: null }` keep the content.
- An old version changes nothing and gives 409. The current version writes, and the version it returns works for the next write.
- The filter gets the microsecond string unchanged.
- Text fields without a version give 409 and change nothing.
- A hidden update is 403 and a taken slug is 400. No failure answers 200.
- A draft save without `is_published` and a new draft refresh nothing; a live save, a publish, a new post published at once and a
  delete do. A failed write refreshes nothing.

### Task 4: Markdown to the editor's HTML, and the safety check
**Depends on:** Task 1 (uses the Markdown and HTML parsers it adds)
**Files:** `lib/markdown-to-post-html.ts`, `lib/markdown-to-post-html.test.ts`, `lib/stored-html.ts`, `lib/stored-html.test.ts`, `components/extensions/post-extensions.ts`, `components/simple-editor.tsx`

`components/extensions/post-extensions.ts` exports `postExtensions`, the extensions that decide what a post can hold, with their
current settings from `simple-editor.tsx`: StarterKit, the code block, Link, Underline, Image, LinkCard, Callout, PrivateNote and
the table. `SimpleEditor` uses that list and adds the ones that only change behaviour. Nothing else in the editor changes.

```ts
// lib/markdown-to-post-html.ts, runs in a Node route with no DOM
export function markdownToPostHtml(markdown: string): { html: string; warnings: string[] };

// lib/stored-html.ts, runs in a Node route with no DOM
export function applyReplacements(
  html: string, replacements: { old_text: string; new_text: string }[],
): { ok: true; html: string } | { ok: false; error: string };
export function blocksWithoutMarkdown(html: string): ("link card" | "private note")[];
```

Neither file may import a component or tiptap: those carry React views. The rules are in the spec's "Post format" section.
`markdownToPostHtml` puts its own output through the same safety check that `applyReplacements` uses, so there is one set of
rules.

Things that go wrong here:

- Code in the editor drops every other mark on the same text, links included. The order of nested marks is fixed by the editor.
- An image is a block: one inside a paragraph, a heading or a link has to come out of it.
- GitHub has five alert types and the editor has four callouts: `IMPORTANT` is `note`, `CAUTION` is `danger`.
- Line breaks inside a paragraph are spaces in the editor. Cells and list items hold paragraphs.
- The safety check compares with the HTML before the edit, by count, so an old odd tag does not block an edit but a second one
  does.
- A replacement may move or edit an existing link card or private note. A YouTube embed in the form `lib/youtube.ts` writes is
  allowed.

Acceptance:

- For every construct in the spec, and for one long post that mixes them, opening the result with a real tiptap `Editor` on
  `postExtensions` and reading `getHTML()` gives the same string, and gives it again the second time.
- Lists in lists, a list in a quote, a table with inline marks and an empty cell, a code block with a language, with none, and
  with `<` and `&` in it, a `mermaid` block, every alert type, bold with code, a link around code, Vietnamese text.
- Warnings: headings 4 to 6, task items, a footnote, a link around code and a kept tag each give one that names the place, and
  clean Markdown gives none. `Array<string>` in a sentence shows as that text.
- `<br>` is a line break, also in a table cell. A comment leaves nothing behind.
- `http`, `https`, `mailto`, `tel`, path and anchor links stay; any other link leaves its text. An `http`, `https` or path image
  stays; any other image leaves its alt text, with a warning.
- `<script>`, an inline event handler, `javascript:` and `data:` links in their disguised forms (mixed case, entities, tabs) are
  gone from converted Markdown, and make `applyReplacements` fail with a message that names them.
- A replacement that is only unsafe in its place fails: `https://` in an existing `href` replaced by `javascript:`.
- Old text that is missing or occurs twice fails and says which one; a later replacement sees the result of an earlier one; one
  failure means no change at all.
- An unclosed tag comes out closed. `</aside>` inside an attribute value is refused.
- `blocksWithoutMarkdown` finds bookmark cards, embed cards, the old `data-youtube-id` form and private notes, and nothing in a
  code block that only shows such HTML.
- Tests: the two new test files, plus `components/extensions` and `tests/components/simple-editor-rerender.test.tsx`, which must
  still pass.

### Task 5: The Allow page
**Depends on:** Task 2 (adds a step file for its runner and uses its OAuth server)
**Files:** `app/oauth/consent/page.tsx`, `app/oauth/consent/consent-form.tsx`, `app/oauth/consent/actions.ts`, `app/auth/callback/route.ts`, `lib/site-path.ts`, `lib/site-path.test.ts`, `app/admin/login-button.tsx`, `proxy.ts`, `next.config.ts`, `tests/proxy.test.ts`, `tests/oauth-consent.test.tsx`, `scripts/e2e/steps/10-consent.mjs`

Build the page as the spec's "Allow page" section says, with `supabase.auth.oauth` (`getAuthorizationDetails`,
`approveAuthorization` and `denyAuthorization`, both with `skipBrowserRedirect: true`).

- `lib/site-path.ts` decides whether `next` is a path on this site by resolving it with the URL parser against the site's origin
  and comparing origins. The callback redirects to the resolved URL, not to joined strings.
- `LoginButton` takes an optional `next`. Without it, its redirect address stays exactly as it is today.
- The order of checks in the spec matters: a non-admin or a malformed id must cause no call to the OAuth endpoints.
- Reading the details can approve the request, so one page view reads them once, and nothing prefetches this page.
- `next.config.ts` gets one header rule that stops `/oauth/consent` from being framed.
- The page asks search engines not to index it.

Acceptance:

- `lib/site-path.test.ts`: `/admin`, `/oauth/consent?authorization_id=x` pass; `@evil.example`, `//evil.example`,
  `/\evil.example`, `https://evil.example`, `/<tab>/evil.example`, `javascript:alert(1)`, an empty value and a missing one go to
  `/admin`.
- `tests/proxy.test.ts`: the proxy also matches `/oauth/consent`; the callback follows a good `next` and stays on the site for a
  bad one; its present tests still pass.
- `tests/oauth-consent.test.tsx`: the action refuses a non-admin, a logged-out user and everyone when `ADMIN_EMAIL` is not set; a
  redirect address with another scheme is not followed; a client name with HTML in it shows as text.
- Scenario steps in `10-consent.mjs` (the first also checks the response header that forbids framing and the `noindex` robots
  tag):
  - `consent-logged-out`: shows the Google button; pressing it comes back to the same request, now with Allow and Deny.
  - `consent-allow`: shows the app's name and address; the fake has approved nothing yet; pressing Allow brings the browser to the
    app's address with a code.
  - `consent-deny`: pressing Deny brings it there with `access_denied`.
  - `consent-already-allowed`: shows Continue, stays on the page by itself, and goes on only after the press.
  - `consent-bad-request`: a missing id, a malformed id and a used request each show the short error.
  - `consent-not-admin`: another Google user sees a refusal with no Allow button, and the fake got no call to its OAuth endpoints.

### Task 6: Old tabs cannot overwrite a post
**Depends on:** Task 2 (adds a step file for its runner), Task 3 (sends `expected_updated_at` and reads the 409 it answers)
**Files:** `app/admin/edit/[id]/edit-post-client.tsx`, `app/admin/edit/[id]/page.tsx`, `lib/post-saver.ts`, `lib/post-saver.test.ts`, `lib/editor-draft.ts`, `lib/editor-draft.test.ts`, `tests/admin-editor-save.test.tsx`, `scripts/e2e/steps/20-admin-save.mjs`

Follow the spec's "Protecting posts from old /admin tabs" section.

- `lib/post-saver.ts` holds the version and sends the saves, for autosave and the buttons alike. One save waits for the one
  before it, then sends the newest version. It takes a new version only from a good response, never from props. A post created
  from this tab gets its version from the `POST` response.
- The page passes `updated_at` on as the string it got.
- Autosave sends no `is_published`.
- Each good button save puts the published state it saved into the tab's state. Today the tab keeps the state it loaded: after
  Publish on a draft, the next autosave still runs as if it were a draft. From then on the tab must act as it does for a live
  post: the Save and Unpublish buttons, and autosave to the local draft only.
- After a 409: no more autosave to the server, the typed text goes to the local draft at once and on every later change, and a
  notice in the place of the restore banner says the post changed elsewhere, with a reload button. That button does not bring up
  the browser's leave prompt, since the text is kept. "Save and leave" stays on the page and shows the notice.
- The local draft stores the `updated_at` it was written on. A draft without one (from before this change) counts as written on
  another version.
- Restoring a draft from another version: the banner says first that the server text is newer. After the restore, autosave writes
  only the local draft, and the save status says that it waits for a press of the save button. A good save by button ends that.

Acceptance:

- `lib/post-saver.test.ts`: two saves started together go out one after the other and both work; a 409 and a network error leave
  the version as it was.
- `lib/editor-draft.test.ts`: the version is stored and read back; an old draft without one still loads.
- `tests/admin-editor-save.test.tsx`, with the editor and tldraw mocked: every save carries the version; autosave has no
  `is_published`; after a 409 no further autosave goes out and the local draft has the text; new props with a newer version do not
  change what is sent; a draft restored from another version sends nothing until the save button is pressed; a second save right
  after a new post was created is a `PUT` with the version from the `POST` response; after Publish on a draft no autosave goes to
  the server, and after Unpublish it does again.
- Scenario steps in `20-admin-save.mjs`, typing in the real editor:
  - `editor-own-saves`: an autosave, then the save button, then another autosave all reach the server.
  - `editor-changed-elsewhere`: the row changes behind the open tab; the notice shows, the row keeps the other text and its
    published state, and more typing sends nothing.
  - `editor-live-conflict`: the same on a published post, where the 409 comes from the Save button.
  - `editor-leave-conflict`: with the notice up, a click on a link to `/admin` and then "Lưu nháp rồi thoát" closes the dialog and
    stays on the page with the notice.
  - `editor-reload-keeps-text`: the notice's reload button loads the new text with no leave prompt from the browser, and the banner
    offers the typed text and says the server text is newer.
  - `editor-restore-waits`: after the restore the save status says it waits for a press, and nothing is sent for longer than the
    autosave delay; the save button then writes it.
  - `editor-publish-then-type`: press Publish on a draft, then type for longer than the autosave delay; the row keeps the published
    text and stays published, and the header shows Save and Unpublish.
  - `list-keeps-content`: unpublish, publish, move to trash and restore from the post list, and the content is still there.

### Task 7: The MCP endpoint and its login check
**Depends on:** Task 1 (uses `@modelcontextprotocol/server`)
**Files:** `app/api/mcp/route.ts`, `app/.well-known/oauth-protected-resource/[[...path]]/route.ts`, `lib/mcp/auth.ts`, `lib/mcp/server.ts`, `tests/mcp-endpoint.test.ts`, `docs/claude-post-mcp.md`

Build the endpoint as the spec's "MCP endpoint" section says. It has no tools yet; Task 8 adds them in `lib/mcp/server.ts`:

```ts
// lib/mcp/server.ts
export type PostToolContext = { supabase: SupabaseClient; userId: string; origin: string };
export function createPostServer(context: PostToolContext): McpServer;
```

- `supabase` there is a client with the public key and the caller's token on every request, made for this request only. `userId` is
  the id of the user that Supabase returned for the token.
- The check runs before the SDK sees the request, for every method.
- The route reads the whole response before it returns (the spec says why). Keep the status and headers.
- Read the admin claim from the token's payload only after Supabase has accepted the token. `getUser` gives the database's copy of
  `app_metadata`, which is not what the table policy reads.
- The metadata route answers for the root and for `api/mcp`, and 404 for any other path.

`docs/claude-post-mcp.md`, for the owner, in plain English: the Supabase settings in order, the localhost redirect entry and why,
the two commands for each computer, how to test the login from localhost before the deploy, how to check that the token has
`app_metadata.admin` and what to do if it does not (the endpoint says so with a 403; do not use a service role key), and how to
take access away again.

Acceptance, in `tests/mcp-endpoint.test.ts`, calling the route handlers with only the network to Supabase faked:

- No token and a bad token give 401 with the metadata address and the `email` scope. Another user, an unset `ADMIN_EMAIL`, and an
  admin whose token lacks the claim give 403, the last with its own message. A claim in the database but not in the token is still
  403. Supabase down gives 503. In none of these does the server answer an MCP message.
- The admin can initialize with a 2025-era client message, and the response is complete when the handler returns.
- The metadata names `<origin>/api/mcp` and `<supabase url>/auth/v1`, and other paths are 404.
- No test run prints a token to the console.

### Task 8: The post tools
**Depends on:** Task 3, Task 4 (uses the converter and the replacements), Task 7
**Files:** `lib/mcp/post-tools.ts`, `lib/mcp/post-tools.test.ts`, `lib/mcp/server.ts`, `lib/post-store.ts`, `lib/post-store.test.ts`

The six tools of the spec's "Tools" section, in `lib/mcp/post-tools.ts`, registered from `createPostServer`.

Inputs (strict, so an unknown field is an error):

- `list_posts`: none.
- `get_post`, `publish_post`, `unpublish_post`: `post`, an id or a slug.
- `create_draft`: `title`, `slug`, `markdown`, and optional `description`, `tags` (a list), `type`, `guide_section`, `guide_order`.
- `update_post`: `post`, the same fields all optional, plus `replacements`, `accept_loss` and `expected_updated_at`. `markdown` and
  `replacements` together are an error. Nothing to change is an error.

Details:

- The insert goes into `lib/post-store.ts` beside `updatePost` and returns the same `PostWrite`. It stores `userId` as `author_id`.
- Slugs: lowercase letters, digits and `-`, in parts split by `/`. Articles use `yyyy/mm/dd/name`, guides a single part; say so in
  the description. `listMdxSlugs` from `lib/sync-mdx-supabase.ts` gives the slugs that MDX posts own.
- The descriptions of `create_draft` and `update_post` list the series tags and section keys, built from `GUIDE_SERIES`, and say
  that a guide without a series tag has no public page. They also say not to repeat the title as a heading in the Markdown.
- Tags are stored as one text joined by `, `. Existing rows can have `null`.
- Every write returns `edit_url` (`<origin>/admin/edit/<id>`), `url` (from `hrefForPost` in `lib/tags.ts`), `is_published` and the
  new `updated_at`.
- Reads go through `safeFetch` from `lib/supabase-safe-fetch.ts`. Its timeout, and a failed connection, become "the database is
  waking up, try again in a few seconds". Writes have no timer.
- Old values are returned for the fields that were sent, under the names the tool uses; for `markdown` and `replacements` that is
  the old stored HTML.
- Converter warnings are part of the result.
- `refreshPublicPages()` runs after a write to a live post and after publish and unpublish, not after a draft write.
- Failures are tool errors with one short sentence that says what to do next. A conflict says to read the post again.

Acceptance:

- `lib/mcp/post-tools.test.ts`, through the MCP server with an in-memory Supabase stand-in: the list has no content and no deleted
  posts; a draft is never published, and `is_published` in the input is an error; an update keeps fields that were not sent and
  returns the old values of those that were; an old `expected_updated_at` writes nothing; a row that changes between the tool's read
  and its write is not overwritten; a used slug, also one of an MDX post, an unknown and a deleted post are clear errors;
  full Markdown over a link card or private note is refused without `accept_loss`; a failed write and a policy refusal are never
  reported as success; which writes refresh the pages.
- In the same file: every write result has both links and an `updated_at` that works as the next `expected_updated_at`; the
  descriptions name every tag and section of `GUIDE_SERIES`; a read that times out gives the waking-up message and writes nothing; a
  draft has the caller as `author_id`; converter warnings reach the result.

### Task 9: The MCP scenario, from login to a live post
**Depends on:** Task 2 (adds a step file for its runner), Task 5, Task 6 (its steps save in the editor and expect its notice), Task 8 (its steps call the tools)
**Files:** `scripts/e2e/steps/30-mcp.mjs`, `next.config.ts`

The last task: nothing runs beside it. When a step fails because of a defect in an earlier task's file, fix it there, with a unit
test, and say so in the report.

The built `/api/mcp` function needs `contents/blogs` for the slug check. Look in the route's `.nft.json` after a build, and add
`outputFileTracingIncludes` in `next.config.ts` only if the files are missing.

Acceptance:

- The `.nft.json` of `/api/mcp` lists the MDX files.
- `node scripts/e2e/run.mjs` passes with all step files.
- Scenario steps in `30-mcp.mjs`, with the real client from `@modelcontextprotocol/client`:
  - `mcp-login`: the client starts with no token, registers, the browser opens the Allow page and presses Allow, and the client
    lists the six tools. The resource address in the metadata is the address the client used.
  - `mcp-draft-in-editor`: `create_draft` with every block type from the spec; the returned edit link opens it in `/admin`; after a
    small change that is typed and taken back, and a save, the stored HTML is the same as before.
  - `mcp-publish-live`: the post's page is 404; after `publish_post` the first visit shows it, and `/blog` lists it; after
    `update_post` the first visit shows the new text; after `unpublish_post` it is 404 again.
  - `mcp-old-tab`: a draft is open in `/admin`; `update_post` and `publish_post` run; typing in the tab brings up the notice, and
    the row keeps Claude's text and stays published.
  - `mcp-not-admin`: another Google user's token gets 403 and no row changes.
