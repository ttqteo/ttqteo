# Write posts from Claude Code with MCP: build design

Status: decided for the build, autonomous run
Date: 2026-12-16

This is the owner's spec of the same day (`2026-12-16-claude-post-mcp-design.md`) with the builder's decisions folded in, so
it can be read alone. Items marked **Builder's call** were decided here, with the reason. Where the two differ, this file
wins for the build. It has its own file name because the owner's copy is still uncommitted in the main checkout, and a merge
that adds the same path would be refused.

## Goal

The site owner can write, edit and publish posts from Claude Code, on any computer, after logging in with Google.

## Non-goals

- Claude on web and phone. The login used here may allow it later, but it is not built or tested now.
- A delete tool.
- MDX posts in `contents/blogs`. The tools work only on rows of the Supabase `blogs` table.
- Image upload. Markdown may point to an image URL that already exists.

## Facts checked on 2026-12-16

- `PUT /api/posts/[id]` writes `content: content || null`, so leaving `content` out erases the post. The post list sends only
  `{ is_published }` or `{ deleted_at: null }`, so publish, unpublish and restore from the list erase the text today.
- The production `blogs` table has `type`, `tags`, `guide_section` and `guide_order`. Old rows hold `tags: null`.
- `updated_at` comes back with microseconds (`2026-10-20T03:28:47.586552+00:00`). A trip through `Date` loses them.
- The Supabase project answers "OAuth server is disabled".
- Supabase Auth source (`supabase/auth`, master):
  - `GenerateAccessToken` puts `app_metadata` in every access token, OAuth client tokens included. So the claim the table
    policy needs should be there. This is read from source, not seen on a live token.
  - Reading the details of a request (`GET /oauth/authorizations/{id}`) ties the request to the user who reads it, and if that
    user already allowed the same app, it approves the request at once and returns a redirect URL.
  - The consent endpoints refuse an unknown `Origin` header but accept a call with none, so a call from our server works from
    localhost too.
- auth-js puts `authorization_id` into the request path without encoding it.
- `GET /auth/v1/user` returns `app_metadata` from the database, not from the token. The table policy reads the token.
- `@modelcontextprotocol/server` 2.5.0 serves both protocol generations. For 2025-era clients it returns the `Response` first
  and runs the tool while the body is read (probed). Next.js collects `revalidatePath` calls when the route returns, so a call
  made later can be lost.
- `code` in the editor excludes every other mark, the link mark included. `Image` is a block node.
- `prebuild` moves a database post to the trash when an MDX post has the same slug.
- `next build` and `next start` work against a fake Supabase on localhost; the build takes about 100 seconds.

## Architecture

```mermaid
sequenceDiagram
  participant C as Claude Code
  participant M as ttqteo.dev/api/mcp
  participant S as Supabase Auth
  participant P as Allow page on ttqteo.dev
  participant D as blogs table
  C->>M: request without a login
  M-->>C: 401, with the address of the login server
  C->>S: register and start the login
  S->>P: send the browser to the Allow page
  P->>S: Google login if needed, then Allow
  S-->>C: access token and refresh token
  C->>M: tool call with the access token
  M->>D: query as the user, checked by the table policy
```

### MCP endpoint

- `/api/mcp`, Streamable HTTP, Node.js runtime, stateless.
- **Builder's call: use `@modelcontextprotocol/server` 2.5.0 alone, without `mcp-handler`.** The SDK already has the HTTP
  handler for both protocol generations and the bearer helpers. `mcp-handler` would add a layer, `chalk` and `commander` for
  nothing this site uses.
- **Builder's call: the route reads the whole response body before it returns.** Then the tool has finished inside the
  request, and its cache refresh is not lost. Subscriptions are off (`maxSubscriptions: 0`), so no response stays open.
- Protected resource metadata at `/.well-known/oauth-protected-resource/api/mcp` (the RFC 9728 place) and at
  `/.well-known/oauth-protected-resource`. It names `<site origin>/api/mcp` as the resource and `<supabase url>/auth/v1` as the
  login server.
- **Builder's call: the metadata and the 401 both ask for the scope `email` only.** MCP clients take the scope from there, so
  Claude Code has no reason to ask for `openid`, and the project can keep HS256 signing. The signing key does not change.
- Answers before any tool runs:

| Case | Answer |
|---|---|
| no token, bad token, expired token | 401 with `WWW-Authenticate: Bearer resource_metadata="..."` |
| a valid user who is not the admin, or `ADMIN_EMAIL` not set | 403 |
| the admin, but the token has no `app_metadata.admin` of `true` | 403 that says the token lacks the admin claim |
| Supabase Auth cannot be reached | 503, try again |

- **Builder's call: the claim is read from the token itself**, after Supabase has verified it. Without the claim the table
  policy would hide drafts and drop writes with no error. The owner's rule stands: no service role key as a way around it.
- A 503 and not a 401 when Supabase is down, so Claude Code does not start a new login for nothing.
- It queries Supabase with the public key and the user's access token. No service role key, no static token. Tokens are never
  logged.

### Allow page

- `/oauth/consent`, with `authorization_id` in the query. Vietnamese text like the rest of `/admin`, in the look of the
  `/admin` login screen, with Tailwind classes only.
- If nobody is logged in, it shows the existing Google login, which comes back to the same `authorization_id`.
- It shows the name of the app that asks and the address the login goes to, with Allow and Deny. It says that the app chose
  that name itself. It never approves without a press.
- Order of checks: shape of `authorization_id` (letters, digits, `_` and `-` only, because auth-js puts it into a URL path),
  then login, then admin, then Supabase. A non-admin never reaches Supabase, because reading the details would tie the request
  to their account. (**Builder's call**)
- The decision is a Server Action that checks the admin again. Calls go from our server, so localhost works too.
  (**Builder's call**)
- If the app was allowed before, Supabase returns a redirect URL instead of the details. The page shows a Continue button and
  does not redirect by itself. (**Builder's call**: this keeps "never without a press")
- Only `http:` and `https:` addresses are followed. (**Builder's call**)
- The page may not be framed. (**Builder's call**)
- Missing, expired or already used requests show a short error.
- `proxy.ts` also runs on `/oauth/consent`, so an expired session is refreshed where cookies can be written.
- `app/auth/callback/route.ts` accepts only a path on this site in `next`. Anything else goes to `/admin`.

### Tools

| Tool | What it does |
|---|---|
| `list_posts` | Lists posts with id, slug, title, type, published state and dates. No content. Deleted posts are left out. |
| `get_post` | Returns one post by id or slug, with its stored HTML. |
| `create_draft` | Creates a post from title, slug, description, tags, type and Markdown. Always unpublished. |
| `update_post` | Changes only the fields that are sent, on drafts and live posts. Returns the old values of those fields. |
| `publish_post` | Sets `is_published` to true. |
| `unpublish_post` | Sets `is_published` to false. |

- `create_draft` and `update_post` do not accept a published field. Unknown fields are an error, not ignored.
- `type` is `article` or `guide`. Guides also take `guide_section` and `guide_order`. A guide needs a series tag to have a
  public address, so the tool descriptions list the tags and sections from `GUIDE_SERIES`.
- Every write sets `updated_at`, publish and unpublish included, so an old `/admin` tab sees the change.
- Each tool that writes returns the `/admin/edit/<id>` link, the public link and the new `updated_at`.
- `update_post` takes an optional `expected_updated_at`.
- **Builder's call: `update_post` always writes against the `updated_at` of the row it read**, so an `/admin` save that lands
  between its read and its write is not lost, even when `expected_updated_at` is not sent.
- **Builder's call: every tool reads before it writes.** A sleeping database is then reported at the read, before anything is
  written.
- **Builder's call: no timer cuts off a write.** A write that timed out may still land, so a short wait is only put on reads. When
  the connection fails during a write, the message says to read the post before trying again.
- **Builder's call: `create_draft` stores the caller as `author_id`,** as `POST /api/posts` does.
- **Builder's call: a deleted post is "not found" to every tool.**
- **Builder's call: a slug that an MDX post owns counts as already used**, because the next deploy would move the new post to
  the trash.

## Post format

- Claude sends Markdown. The server turns it into HTML that the `/admin` editor can open and save without change: headings,
  lists, tables, code blocks with a language, Mermaid blocks, links, images, quotes, and callouts from GitHub alert syntax.
- **Builder's call: the converter writes the editor's own HTML shape directly from the Markdown tree.** The editor's
  extensions carry React views and cannot run in a route, and running them would bring a fake DOM to production. The tests run
  the real extensions over the converter's output instead. The extension list moves to one module that the editor and the tests
  share.
- What has no place in the editor is turned into the closest thing it has, and the tool returns a warning for each: headings
  4 to 6 become heading 3, task items keep `[ ]` or `[x]` as text, footnotes become plain text, a link around code keeps the
  link.
- Raw HTML in Markdown is not passed through. `<br>` becomes a line break and comments are dropped. Any other tag is kept as
  visible text with a warning, so `Array<string>` in a sentence is not lost. (**Builder's call**)
- Links that are not `http`, `https`, `mailto`, `tel`, a path or an anchor lose the link and keep the text. Images must be
  `http`, `https` or a path.
- `update_post` also takes a list of exact text replacements on the stored HTML, applied in order. Each old text must occur
  exactly once at its turn, or nothing is written.
- **Builder's call: the safety check runs on the whole post after the replacements, not on each new text.** A new text can be
  harmless alone and unsafe in its place. The check lists what the editor never writes (other tags, other attributes, scripts,
  `javascript:` links, comments, foreign iframes, `<aside` inside an attribute value). A replacement that adds such a thing is
  refused and named. Things an old post already had do not block an edit.
- The `<aside` rule protects private notes: `stripPrivateNotes` looks for the tag in the text, so `</aside>` inside an
  attribute would end a note early and show the rest to readers.
- The result is stored as the HTML parser writes it back, so an unclosed tag cannot reach the page.
- Full Markdown replacement is refused when the post holds a link card or a private note, unless the call says it accepts the
  loss.

## Protecting posts from old `/admin` tabs

Owner's decision: an old tab must not overwrite what Claude wrote.

- The editor sends the `updated_at` it loaded as `expected_updated_at` with every save, autosave included. The check and the
  write are one database statement. The value is compared as the string the database returned.
- If the row has changed, the API writes nothing and answers 409.
- **Builder's call: a `PUT` that carries text fields but no `expected_updated_at` is also a 409.** That is what a tab opened
  before this deploy sends. The list actions send only `is_published` or `deleted_at` and stay allowed.
- **Builder's call: autosave stops sending `is_published`,** so it can never unpublish or publish anything.
- **Builder's call: the tab takes the published state from each good button save.** Today it keeps the state it loaded. After
  Publish on a draft the tab still thinks the post is a draft, and the next autosave unpublishes it. Without this fix autosave
  would write unreviewed text to a live post instead.
- After a 409 the editor stops autosaving, keeps the typed text in the local draft, and shows that the post changed elsewhere,
  with a reload button. After the reload the restore banner offers the local text.
- After each good save the editor takes the new `updated_at` from the response. It never takes it from new props, since
  `router.refresh()` can bring a newer version while the old text is still on screen. Saves from one tab run one at a time.
- The local draft remembers the `updated_at` it was written on. When that is not the one the server has now, the banner says the
  server text is newer, and after a restore nothing goes to the server until the owner presses a save button. That press is the
  owner's choice.
- `PUT` writes only the fields that were sent.
- **Builder's call: `PUT` no longer retries with fewer columns.** The columns exist, and the retry reported success while it
  dropped fields.

## Fresh pages for readers

After a write that readers can see, every cached page is marked stale with `revalidatePath("/", "layout")`. (**Builder's
call**: a post shows on its own page, `/blog`, the home page, tags and series, the site is small, and one call cannot miss a
page.) Draft saves do not refresh anything. This holds for the tools and for `/admin`: `PUT`, `DELETE`, and
`POST /api/posts` when a new post is published at once.

## Errors

Tools return short messages that Claude can act on: slug already used, post not found, changed since it was read, text to
replace not found or found more than once, unsafe HTML, write refused by the table policy, and database waking up (try again).
Write failures are never reported as success.

## Order of work in this run

The owner's order had stops for the owner after the Allow page and before the deploy. Nobody is at this run, so:

- Everything is built. The endpoint refuses a token without the admin claim, so the case the owner wanted to catch by hand
  shows itself as a clear 403.
- Nothing is pushed or deployed, and no Supabase setting is changed.
- The owner's setup and the live login test are written down in `docs/claude-post-mcp.md` and stay open in the report.

## Owner setup

- Turn on the OAuth server, turn on dynamic client registration, set the authorization path to `/oauth/consent`.
- To test from localhost, the redirect URLs must allow `http://localhost:3000/**`. The login now returns to
  `/auth/callback?next=...`, and an entry without a wildcard does not match an address with a query.
- Then, on each computer:

```
claude mcp add --transport http ttqteo https://ttqteo.dev/api/mcp
claude mcp login ttqteo
```

## Testing

- Unit tests (vitest) for the converter against the real editor extensions, the safety check, the replacements, the partial
  update, the `next` check, the endpoint's answers and the tools.
- **Builder's call: a scripted scenario of the built site.** `scripts/e2e/run.mjs` builds the site against a fake Supabase on
  localhost, starts it, and drives a real browser and the real MCP client through it. It covers the Allow page, the editor's
  conflict flow, the post list, and a login and publish from MCP. It never touches the real project.
- Not testable here: the live Supabase OAuth server, Claude Code's own login, and the deployed site.
