# Posts that are a whole HTML page: build design

Status: decided for the build, autonomous run
Date: 2026-12-27
Canvas: `D:\ttqspace\ttqteo\.superpowers\design\custom-html-posts\project` (boards `A-code-beside-preview.dc.html`,
`A-site-bar.dc.html`)

This is the owner's spec of the same day (`2026-12-27-custom-html-posts-design.md`), word for word, with the builder's
decisions in place of its section "Left to the builder", so it can be read alone. Where the two differ, "Builder's
decisions" wins for the build. It has its own file name because the owner's copy is still uncommitted in the main
checkout, and a merge that adds the same path would be refused.

Items marked **Agent's call** were decided by the agent that wrote the owner's spec. The owner confirmed everything else.

## Goal

The owner can publish a blog post that is a complete HTML page with its own CSS and JavaScript. They write or paste it
in `/admin`, or ask Claude Code to write it through the MCP server.

In this document an "HTML post" is this new kind. A "normal post" is what the TipTap editor writes today.

## Non-goals

- HTML blocks inside a normal post, and a source view for normal posts.
- Turning a post from one kind into the other.
- HTML posts as chapters of a series.
- Uploading an `.html` file, or a page made of several files. (**Agent's call**)
- Storage in the browser for the page (`localStorage`, `IndexedDB`), and embedded YouTube players. See Limits.

## What exists today

- `blogs.content` holds the HTML of a post. `app/blog/[...slug]/page.tsx` reads it and renders it with
  `components/post-body.tsx` and `components/post-html.tsx`, straight into the page. The page is static with
  `revalidate = 300`.
- `components/simple-editor.tsx` (TipTap) drops every tag it does not know, so it cannot open an HTML post without
  damage.
- The MCP tools (`lib/mcp/post-tools.ts`) take Markdown, or exact replacements on the stored HTML, and refuse any tag
  outside the list in `lib/stored-html.ts`.
- `/blog` and `/admin` share the origin `ttqteo.dev`. The Supabase login cookies are readable by JavaScript
  (`httpOnly: false`, `sameSite: lax`, the defaults of `@supabase/ssr`). So a script that runs in the page itself could
  act as the admin. This is why an HTML post is isolated.

## What the reader sees

Board: `A-site-bar.dc.html`.

- The address is `/blog/<slug>`, the same as any article.
- The site's top bar (`components/navbar.tsx`) stays. Everything below it is the owner's page, the full width of the
  window and the rest of its height. The page scrolls inside its own area.
- There is no title block, date, tags, contents rail, reader controls or footer around it. The title, description, date
  and tags still appear in the lists and in the page metadata.
- The height accounts for the admin toolbar (36px) when the owner is logged in. On a phone it uses the dynamic
  viewport height, so the browser's own bar does not cover the end of the page. (**Agent's call**)
- Reading progress and scroll restore do not run for an HTML post. (**Agent's call**)
- The loading skeleton of `/blog/[...slug]` is drawn for normal posts. It may show for a moment before an HTML post, but
  the finished page must not jump or show two scroll bars. (**Agent's call**)

## How the page runs

The blog page draws the top bar and an `<iframe>`. The iframe loads the raw HTML from a separate address on
`ttqteo.dev`, served by a new route handler.

```mermaid
flowchart LR
  R["Reader opens /blog/slug"] --> P["Blog page: top bar and iframe"]
  P --> H["Raw HTML address, sandboxed"]
  H --> D["blogs.content"]
```

### The raw address

- It returns `content` exactly as stored, as `text/html; charset=utf-8`.
- It answers only for a published, not deleted HTML post. Everything else, a normal post included, is a 404. It reads
  through the cookie-free client (`lib/supabase-public.ts`).
- It is cached like the blog page. `refreshPublicPages()` (`lib/public-cache.ts`) must refresh it too, so a saved edit
  shows without waiting for the cache.
- It always sends `Content-Security-Policy` with a `sandbox` directive that does not include `allow-same-origin`, and
  `frame-ancestors 'self'`. Without that header, opening the address directly would give the page's script the login
  cookies. It also sends `X-Content-Type-Options: nosniff` and `X-Robots-Tag: noindex`. (**Agent's call**: the last
  three headers)

### The sandbox

- Both the iframe attribute and the header set it, and neither may contain `allow-same-origin`.
- Scripts, forms, new tabs and dialogs are allowed. A link with `target="_top"` works on a click by the reader. A page
  cannot move the reader away on its own. (**Agent's call**: the list, apart from scripts)
- New tabs opened by a link are normal tabs, not sandboxed ones, so links to other sites work. (**Agent's call**)
- The iframe has the post's title as its `title`.

### Processing

Nothing in the pipeline of normal posts touches the HTML: no private note stripping, no heading ids, no code block
chrome, no Mermaid, no sanitizing. The page `/admin/notes`, which finds private notes by scanning `content`, skips HTML
posts. (**Agent's call**: the notes page)

## Limits the owner accepted

- JavaScript, fonts, images and libraries loaded from other sites work. A call to an outside API works when that API
  allows any origin.
- `localStorage` throws in the page. A page that uses it must catch the error.
- A YouTube video cannot be embedded in the page. Tested in Chrome on 2026-12-27: the player is a black box inside the
  sandbox and plays outside it. A page that wants a video shows a picture that links to YouTube in a new tab. Other
  embeds that need their own cookies or storage may fail too. The owner chose this over a separate domain.
- The theme button in the top bar does not change the page. The page picks its own colors.
- A link to another page must carry `target="_top"` or `target="_blank"`. Without it the link opens inside the frame.
  In-page links (`#part-1`) work.

## Storage

- One new column on `blogs` says whether a post is normal or HTML. Every existing row is normal, which is the default.
- `type` stays `article` or `guide`. An HTML post is always `article`. The API and the MCP tools refuse an HTML post of
  type `guide`. (**Agent's call**: refusing)
- The change is one SQL file in `supabase/`, in the style of the ones there, that is safe to run twice. The owner runs
  it in Supabase before the deploy.
- Until it has been run, the site must keep working for normal posts: the lists, the post pages, saving and creating.
  `selectPostRows` in `lib/posts.ts` already falls back this way for older columns. (**Agent's call**)
- The kind is set when the post is created and never changes. The update route and the MCP tools do not write it.

## The writing page

Board: `A-code-beside-preview.dc.html`.

### Creating

- The New button in `/admin` offers a normal post or an HTML post. The `+ new blog` link in the admin toolbar keeps
  opening a normal post. (**Agent's call**: the toolbar link)
- `/admin/edit/<id>` opens the right page for the kind of the post. An HTML post never reaches the TipTap editor.
- The post list marks HTML posts, so the owner can tell them apart. (**Agent's call**)

### Layout

- The header is the one of today's editor: back, save status, more actions, Save Draft and Publish, or Unpublish and
  Save for a live post. There is no Viết / Xem trước switch on a wide screen.
- One row of fields under it: title, description, address, tags. There is no type, series or section.
- Below, two panes side by side fill the rest of the window: the code on the left, the preview on the right.
- The preview updates by itself shortly after typing stops.
- The preview shows the page as a reader's desktop window would, scaled down to fit the pane, with the top bar above it.
  The page inside must lay itself out for the desktop width, not for the width of the pane.
- On a phone the two panes become two tabs, Viết and Xem trước. The preview there uses the real width. (**Agent's
  call**: the real width)
- Not in the page: the drawing board, the editor's layout options, and Copy Markdown. Copy text becomes copy HTML.
  (**Agent's call**)

### The code box

- It keeps the text exactly as typed or pasted, shows line numbers, and handles a file of several thousand lines without
  lag while typing.
- Tab indents. A keyboard user can still leave the box. (**Agent's call**)

### Images

- Pasting an image into the code box, or pressing an image button, uploads it the way today's editor does
  (`components/use-image-upload.ts`, the `blog-images` bucket) and inserts an `<img>` tag with its address at the cursor.
- The board does not show the button. It goes in the header, beside the more actions button. (**Agent's call**: the place)
- While the upload runs the code does not change, so a save never holds an address that does not exist yet. The tag goes
  where the image was pasted, even if the owner typed elsewhere meanwhile. One undo removes it. (**Agent's call**)
- A failed upload shows a message and inserts nothing.
- Dropping an image file on the box does the same as pasting it. (**Agent's call**)
- Claude cannot upload images through the MCP server, as today.

### The preview

- It runs the code that is in the box, saved or not, with the same sandbox as the public page. It must never run in the
  origin of `/admin`: the owner is always logged in there.
- In-page links should work in the preview as they do on the public page. (**Agent's call**)

### Saving

The behavior of today's editor is kept, by sharing its code rather than copying it where that is practical:

- a draft saves itself, a live post saves itself only to the local draft;
- the restore banner, the "changed elsewhere" notice after a 409, and the warning when leaving with unsaved changes;
- the version check with `expected_updated_at`.

A Vercel function accepts a body of at most 4.5 MB. A page over 2 MB is refused before it is sent, with a message that
says the size and suggests uploading images with the image button instead of embedding them. The API and the MCP tools apply the same limit.
(**Agent's call**)

## Claude Code (MCP)

- Claude can create an HTML post, always as a draft, and publish it with today's `publish_post`.
- Claude can replace the whole HTML of a post, and can make exact text replacements on it with today's rules: each old
  text occurs once, or nothing is written.
- The safety list of `lib/stored-html.ts` does not apply to HTML posts, and the HTML is not normalized. It still applies
  to normal posts, unchanged.
- Markdown sent for an HTML post is refused, and a whole HTML page sent for a normal post is refused. Each message says
  what to send instead.
- `list_posts` and `get_post` say which kind a post is.
- The tool descriptions state the limits above (no `localStorage`, no embedded YouTube, `target` on links), that the page needs a viewport meta tag and its own `<title>`-like
  heading, and that it is shown under a 56px bar. (**Agent's call**)
- Whether this is a new tool or new fields on `create_draft` and `update_post` is left to the builder.
- `docs/claude-post-mcp.md` gets a short section on HTML posts. (**Agent's call**)

## Lists

- HTML posts appear on `/blog`, on tag pages and on home like any article, and follow the same rule for the sitemap and
  search engines (`BLOG_INDEXED` in `lib/sitemap-entries.ts`).
- Where a list shows a read time, an HTML post counts the words a reader sees, not scripts and styles, or shows none.
  Which of the two is left to the builder.
- The share image (`/og/...`) works as for any article.

## Errors

- The raw address fails or the database is asleep: the reader sees the top bar and the browser's or the site's error,
  never another post and never a page without the sandbox header.
- An HTML post with empty content shows an empty area under the bar. Publish is refused while the code box is empty.
  (**Agent's call**)
- A script error inside the page stays inside the page.

## Testing

- Unit tests (vitest): the raw route answers only for published HTML posts, keeps the content byte for byte, and always
  sends the sandbox header without `allow-same-origin`; the kind cannot be changed by an update; `guide` is refused; the
  size limit; normal posts still work when the column is missing; the MCP rules above.
- A test that fails if `allow-same-origin` appears in the iframe's sandbox or in the header.
- In a real browser, logged in as the admin (`scripts/e2e`), with a post whose script tries each of these. All must fail:
  read `document.cookie`, read `parent.document`, and call `/api/posts` with credentials. Run it in the public page, in
  the raw address opened directly, and in the `/admin` preview.
- An image pasted into the code box is uploaded and its tag lands at the paste position; a failed upload changes nothing.
- In a real browser: an in-page link scrolls, `target="_top"` opens another post in the whole window, one scroll bar
  only, light and dark theme, and a phone width.
- An edit to a live HTML post shows on the public page after the save, without waiting five minutes.
- An existing normal post opens, saves and renders as before.

## Order of work

1. The SQL file, and reading and writing the new column.
2. The raw address and the public page, with the isolation tests.
3. The writing page.
4. The MCP tools and their document.
5. **Stop for the owner:** run the SQL in Supabase, then deploy. The live site has no Git link today, so a push does not
   deploy it.

## Facts checked on 2026-12-27

Measured in Chrome 159 with the login cookie set, a frame with the sandbox list below, and a page whose script tries to
read `document.cookie`, `parent.document` and `/api/posts` with credentials.

| How the frame gets the page | The three reads | In-page link | `/images/x.png` | Update adds a Back step |
|---|---|---|---|---|
| A served address with the `sandbox` header | all fail | scrolls | loads | not applicable |
| `srcdoc` | all fail | loads `/admin/edit/<id>` into the frame | loads | yes, unless the frame is new |
| A `blob:` address | all fail | scrolls | does not load | not measured |
| A served empty shell that writes the code it is sent | all fail | scrolls | same base address as a served page | no, with a new frame each time |

- The request the frame's script makes to `/api/posts` carries no cookie, and its answer cannot be read.
- Writing a 2 MB page through the shell takes about 0.15 s.
- A page in a frame that came with the HTML can see `innerWidth` 0 in its first script: once in three loads. It is right
  a moment later.
- `revalidatePath("/", "layout")` puts a stale mark on `/layout`, and Next gives that tag to route handlers too
  (`node_modules/next/dist/server/lib/implicit-tags.js`), so `refreshPublicPages()` needs no change.
- A cached `GET` route handler needs `dynamic = "force-static"`, as `app/og/[[...path]]/route.tsx` has.
- Read from the repo's own fake and tests, not measured on the live project: a missing column answers `42703`
  (`column blogs.x does not exist`) on a select, and `PGRST204` on a write.
- A script loop that never ends in the frame does not stop the page around it: a click there is answered in 4 ms.

## Builder's decisions

### Storage

- The column is `format text not null default 'normal'`, with a check for `normal` or `html`. Not `kind`: next to
  `type` those two read as the same thing. The file is `supabase/add_blogs_format_column.sql`.
- In code a missing `format` means `normal`. That is what makes the site work before the SQL is run, and it keeps
  `format` optional on `UnifiedPost`.
- `format: "normal"` is never written, so an insert of a normal post does not name the column.
- `updatePost` drops `format` from any patch. That is the one place both the update route and the MCP tools go through.
- Single post reads already select `*`, so they work with the column missing. The read behind `/admin/notes`
  (`getPostsWithPrivateNotes`) names its columns today and changes to `*`: it reads `content` anyway. `selectPostRows` and
  `list_posts` go on naming columns, to leave `content` out, so both fall back when `format` is missing.

### Rules in one module

`lib/html-post.ts` holds the format type, the sandbox list, the headers, the size limit and the raw address. The public
frame, the preview, both route handlers, the API and the MCP tools import from it, so the frame and the header cannot drift.

- Sandbox: `allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox
  allow-top-navigation-by-user-activation`. Nothing else.
- Size: 2 MiB of UTF-8 text in `content`. JSON escaping at worst about doubles a normal page, which stays under 4.5 MB.
  The API answers 413 with code `too_large`. The limit is only for HTML posts.
- The update route reads the row's `format` only when the patch could break a rule: `type: "guide"`, or a `content` over
  the limit. Every other save stays one statement.

### Public page

- The raw address is `/raw/<slug>`. It is a static route handler with `revalidate = 300`.
- A post that is not a live HTML post is a 404 with the same headers. A database failure throws, so Next keeps the last
  good copy, and without one answers its own error page. A failure must not be cached as a 404.
- Before the SQL is run there is no HTML post, so every raw address is a 404. A missing `format` column is not a database
  failure: `getPublishedHtmlContent` selects `*` and returns `null`.
- The page is a frame that fills what the bar and the toolbar leave, by a marker class and `:has()` rules in
  `app/globals.css`, the way `.page-frame` already works. The shell gets the height of the dynamic viewport and the frame
  takes the rest of the column, so no bar height is written twice.
- The frame has a white background and `color-scheme: light`, in the public page and in the preview. `HtmlPostFrame` sets
  both itself, not a rule in `app/globals.css`. Without that a page
  that sets no background is white in the dark theme and the site's off-white in the light one (measured), so the theme
  button would change it.
- An HTML post shows no read time. A page often writes its text by script, so a count would be wrong.

### Preview

- The preview frame loads `/raw-preview`, a static empty shell with the same headers as the raw address. The shell takes
  one message, only from the window that frames it, and writes it as the document. `/admin` sends the code to it. The
  table above is why: it is the one way that keeps in-page links and site addresses working, and the code never reaches
  a server or the origin of `/admin`.
- Each update is a new frame, about half a second after the last change. An update in the same frame would meet its own
  `const` declarations and add a Back step. So the preview goes back to the top after an update.
- The desktop window is 1280 x 860, the size of the board, bar included, drawn at the largest scale up to 1 that fits the
  pane, at the top left. A window of a fixed height keeps `100vh` true.
- The bar is the site's own `Navbar`, inert, with `blog` marked as the current page.
- A phone is under 768px, where the admin rail also goes away.

### Code box

- CodeMirror 6: `@codemirror/state`, `view`, `commands` and `search`. Loaded only by the writing page.
- No syntax colors and no line wrapping, as on the board.
- `search` is in because the box draws only the lines on screen, so the browser's own find would miss the rest.
- Line breaks are kept as LF once the text is edited. An HTML parser reads CRLF as LF, so the page is the same. Opening
  and leaving a post changes nothing. Every other character stays as typed.
- Tab indents. Escape and then Tab leaves the box, which CodeMirror has built in, and the box says so to screen readers.
- While an image uploads, its place is a mark that is not part of the text and moves with it. The tag goes in as one
  undo step of its own.
- An image still uploading counts as unsaved work, in both editors. The first save of a new post and "save and leave" are
  refused with a message until the upload ends: both replace the page, and the tag would have nowhere to go. Every other
  save goes on as before. Leaving during an upload asks first.
- The rule for which paste is an image is the one of today's editor. It moves out of the TipTap file to
  `lib/image-files.ts`, so the code box does not load TipTap.

### Writing page

- The save logic and the header of today's editor become a hook and a few components beside it, used by both pages. The
  tests of today's editor must pass unchanged.
- A new HTML post is `/admin/edit/new?format=html`. It starts empty, with a hint in the box, so pasting a whole page works.
- A new HTML post has its own local draft slot. In the slot of a new normal post, each editor would offer the other's draft.
- `publish_post` also refuses an HTML post that is empty. The publish button of the post list does not check.

### MCP

- No new tool. `create_draft` and `update_post` get a field `html` beside `markdown`: one of the two on create, at most
  one of `html`, `markdown` and `replacements` on update. What was sent decides the format of a new post.
- Markdown that starts with a doctype or an `<html>` tag is refused with a pointer to `html`.
- The descriptions also say that the first script may see a width of 0, so a page that measures itself does it on
  `resize` or with a `ResizeObserver`.

### Known limits

- The browser keeps about 5 MB of local drafts for the whole site. Two very large unsaved pages may not both fit. This
  is today's behavior, and more likely with HTML posts.
- The preview runs the page's script on every update. A loop that never ends hangs the preview. In Chrome the frame has
  its own process, so the writing page goes on. In another browser it may hang too.

Read `node_modules/next/dist/docs/` before writing Next.js code (see `AGENTS.md`). Do not run `pnpm build` to test: its
prebuild step writes to the real Supabase. Use `pnpm exec next build`.
