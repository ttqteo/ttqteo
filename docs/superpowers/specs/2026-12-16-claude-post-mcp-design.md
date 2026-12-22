# Write posts from Claude Code with MCP

Status: draft, under builder check
Date: 2026-12-16

Items marked **Agent's call** were decided by the agent while writing this spec. The owner has not confirmed them.

## Goal

The site owner can write, edit and publish posts from Claude Code, on any computer, after logging in with Google.

## Non-goals

- Claude on web and phone. The login used here may allow it later, but it is not built or tested now.
- A delete tool.
- MDX posts in `contents/blogs`. The tools work only on rows of the Supabase `blogs` table.
- Image upload. Markdown may point to an image URL that already exists. (**Agent's call**)

## What exists today

- `/admin` saves posts as HTML (`editor.getHTML()`) to `blogs.content` through `/api/posts` and `/api/posts/[id]`. These
  routes need the browser login cookie (`lib/supabase-server.ts`), so an MCP client cannot use them.
- Login is Google through Supabase Auth (`app/admin/login-button.tsx`, `app/auth/callback/route.ts`).
- Row level security on `blogs` (`supabase/restrict_blogs_to_admin.sql`) lets only a user whose token has
  `app_metadata.admin = 'true'` write or read drafts. App code also checks `ADMIN_EMAIL` (`isAdminUser`).
- The public page puts stored HTML on the page with no React on the read path, so bad HTML reaches readers.
- `PUT /api/posts/[id]` writes `content: content || null`, so leaving `content` out erases the post. The MCP tools must
  not copy this behavior.
- Public pages use `revalidate = 300`.
- `.env` is tracked in git. No new secret goes there.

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

- `/api/mcp`, Streamable HTTP, on the Node.js runtime.
- It publishes OAuth protected resource metadata that names the Supabase project as the login server. A request with no
  valid token gets a 401 that points to that metadata.
- On each request it verifies the token with Supabase, then requires the user to be the admin (`isAdminUser`). Another
  Google account gets 403 and no tool runs. If `ADMIN_EMAIL` is not set, everyone is refused.
- It queries Supabase with the public key and the user's access token, so the existing policy still applies. There is no
  service role key and no static token.

### Allow page

- `/oauth/consent`, a page on this site that Supabase sends the browser to with an `authorization_id`. (**Agent's call**: the
  path)
- If nobody is logged in, it uses the existing Google login and then comes back with the same `authorization_id`.
- It shows the name of the app that asks and where it will send the login, with Allow and Deny buttons. It never approves
  without a press. This matters because dynamic registration lets any app ask.
- It refuses to approve for an account that is not the admin. (**Agent's call**)
- Missing, expired or already used requests show a short error.
- `app/auth/callback/route.ts` builds its redirect as `${origin}${next}` with no check. The flow depends on `next`, so the
  route must accept only a path on this site: `next=@evil.example` must not leave the site. (**Agent's call**)

### Tools

| Tool | What it does |
|---|---|
| `list_posts` | Lists posts with id, slug, title, type, published state and dates. No content. Deleted posts are left out. |
| `get_post` | Returns one post by id or slug, with its stored HTML. |
| `create_draft` | Creates a post from title, slug, description, tags, type and Markdown. Always unpublished. |
| `update_post` | Changes only the fields that are sent, on drafts and live posts. Returns the old values of those fields. |
| `publish_post` | Sets `is_published` to true. |
| `unpublish_post` | Sets `is_published` to false. |

- `create_draft` and `update_post` do not accept a published field.
- `type` is `article` or `guide`. Guides also take `guide_section` and `guide_order`.
- `update_post` sets `updated_at`.
- Each tool that writes returns the `/admin/edit/<id>` link.
- `update_post` takes an optional `expected_updated_at`. If the row has changed since, it writes nothing and says so. This
  protects an edit made in `/admin` at the same time. (**Agent's call**)

## Post format

- Claude sends Markdown. The server turns it into HTML that the `/admin` editor can open and save without loss: headings,
  lists, tables, code blocks with a language, Mermaid blocks, links, images, quotes, and callouts from GitHub alert syntax
  (`> [!NOTE]`).
- Raw HTML in Markdown is not passed through, and `javascript:` links are removed.
- Some editor blocks have no Markdown form: link cards and private notes. Replacing a whole post with Markdown would lose
  them. So `update_post` also takes a list of exact text replacements on the stored HTML. Each old text must occur exactly
  once, or nothing is written. Full Markdown replacement is refused when the post holds a link card or a private note,
  unless the call says it accepts the loss. (**Agent's call**)
- HTML placed by a replacement goes through the same safety rules as converted Markdown. (**Agent's call**)

## Protecting posts from old `/admin` tabs

Owner's decision: an old tab must not overwrite what Claude wrote.

Today a draft tab autosaves the whole post 5 seconds after a change and always sends `is_published: false`
(`edit-post-client.tsx`). `PUT /api/posts/[id]` has no version check, so an old tab can put old text back and unpublish
the post with no error.

- The editor sends the `updated_at` it loaded with every save, autosave included. The check and the write are one database
  statement, so nothing can change the row between them. The value is compared exactly as the database returned it.
- If the row has changed, the API writes nothing and answers 409.
- After a 409 the editor stops autosaving, keeps the typed text in the local draft (`lib/editor-draft.ts`), and shows
  "changed elsewhere, reload". After the reload the existing restore banner still offers the local text.
- After each good save the editor takes the new `updated_at` from the response, so its own saves never conflict.
- A local draft restored over newer server text must not be saved without the owner's choice.

`PUT` must also stop erasing fields that were not sent. The post list sends only `{ is_published }` to publish or
unpublish, and only `{ deleted_at: null }` to restore (`posts-table.tsx`, `post-actions.tsx`). The route turns the missing
`content` into `null`, so these actions erase the post text. Content is written only when the request has it.
(**Agent's call**: this fix is part of this work, unless it was fixed before.)

## Errors

Tools return short messages that Claude can act on: slug already used, post not found, not the admin, changed since it was
read, and database waking up (try again). Write failures are never reported as success. Tokens are never logged.

## Order of work

1. Build the Allow page and the callback `next` check.
2. **Stop for the owner:** the settings under Owner setup.
3. **Prove the login, on localhost.** Start an OAuth login. Supabase sends the browser to `/oauth/consent` on the Site URL,
   where production has no such page yet. Open the same path and `authorization_id` on the local dev server, log in with
   Google there, and press Allow. Check that the access token has `app_metadata.admin`. Nothing is deployed for this step.
   (**Agent's call**)
   - The Supabase docs do not state that the claim is there. If it is missing, stop and tell the owner. Do not work around it
     with a service role key.
   - If the request cannot be approved from localhost, stop and ask the owner before deploying the page to production.
4. Build the endpoint, the Markdown conversion, the tools, and the protection for old `/admin` tabs.
5. **Stop for the owner** before deploying to production.
6. Test from Claude Code against the deployed site.

## Owner setup

Done by the owner in the Supabase dashboard, at step 2:

- Turn on the OAuth server (beta, no separate charge). On 2026-12-16 the project answered "OAuth server is disabled".
- Turn on dynamic client registration.
- Set the authorization path to `/oauth/consent`.
- Possibly move JWT signing to an asymmetric key. The project publishes no public keys today, so it probably uses HS256,
  and ID tokens (the `openid` scope) fail with HS256. First find out whether Claude Code asks for that scope.

Then, on each computer:

```
claude mcp add --transport http ttqteo https://ttqteo.dev/api/mcp
claude mcp login ttqteo
```

## Testing

- Unit tests (vitest): Markdown to HTML, with each result opened and saved by the editor's extensions without change;
  unsafe HTML and links; partial update keeps fields that were not sent; exact replacement rules; `next` check.
- `/admin` tests: an old tab gets 409 and the row is unchanged; autosave stops and the local text is kept; two saves in a
  row from one tab both work; publish, unpublish and restore from the list keep the content.
- Endpoint tests: no token, bad token, a user who is not the admin, `ADMIN_EMAIL` not set, and the admin.
- By hand: log in from Claude Code, create a draft, open and save it in `/admin`, edit it, publish it, see it on `/blog`,
  unpublish it. Use a test post and remove it in `/admin` after.

## Left to the builder

- The MCP package and its version. `mcp-handler` 2.5.0 supports Next.js 13 and later, and needs
  `@modelcontextprotocol/server` 2.x.
- The look of the Allow page, in the style of `/admin`.
- Whether the signing key must change.
- How to refresh the page cache after a live post changes, so readers do not wait up to 5 minutes.

Read `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`). Do not run `pnpm build` to test: its
prebuild step writes to the real Supabase. Use `pnpm exec next build`.
