# Posts that are a whole HTML page

**Goal:** The owner can write, paste or have Claude write a blog post that is a complete HTML page with its own CSS and
JavaScript, and that page can never act as the logged-in owner.

**Architecture:** A `format` column tells the two kinds apart. `/blog/<slug>` draws the site's bar and a sandboxed frame that
loads `/raw/<slug>`, whose own header sandboxes it too. The writing page in `/admin` shares its save logic with today's
editor and shows the code in a frame of the same kind. Task 1 lands the shared rules; Tasks 2 to 7 then run beside each
other (5 and 6 need nothing from Task 1); Task 8 puts the writing page together.

**Spec:** `docs/superpowers/specs/2026-12-27-custom-html-posts-build-design.md`
**Setup:** `CI=1 pnpm install --frozen-lockfile --prefer-offline`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . & T=$!; node node_modules/eslint/bin/eslint.js --cache --cache-location node_modules/.cache/eslint/ app lib components scripts tests; E=$?; wait $T && [ $E -eq 0 ]`
**Verify:** `if [ -n "$ARC_VERIFY_CHANGED" ] && ! grep -q '^pnpm-lock.yaml' "$ARC_VERIFY_CHANGED"; then tr -d '\r' < "$ARC_VERIFY_CHANGED" | grep -E '\.(ts|tsx|mjs)$' | while read -r f; do if [ -f "$f" ]; then printf '%s\0' "$f"; fi; done | CI=1 xargs -0 -r node node_modules/vitest/vitest.mjs related --run --passWithNoTests --reporter=dot --pool=threads --maxWorkers=4; else CI=1 pnpm install --frozen-lockfile --prefer-offline && CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4; fi`
**Final:** `node scripts/e2e/run.mjs`
**Prototype:** D:\ttqspace\ttqteo\.superpowers\design\custom-html-posts\project

At a merge, Verify runs the unit tests that import a changed file. After a lockfile change and in the final stage it installs
and runs the whole suite. `--passWithNoTests` is there for a merge whose files no test imports, as in the repo's own
`test` script; the final run has no such flag.

On the base commit, with nothing else running, all 1546 unit tests, the check and the 48 scenario steps pass. The unit run
takes about 75 s then, and much longer on a busy machine.

## Rules for every task

- Read the spec first, with "Facts checked" and "Builder's decisions". Task 3 and Task 8 also open their board in the
  Prototype folder (plain HTML with inline styles). Where a board and the spec differ, the spec wins.
- Read the page for what you use in `node_modules/next/dist/docs/` before writing Next.js code.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. Never push, deploy, or touch the real Supabase
  project. The scenario runner builds against a fake.
- Focused tests: `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here. Your own scenario
  steps: `node scripts/e2e/run.mjs --only <file prefix>`, then `--skip-build` to repeat them on the same build.
- The sandbox list, the headers, the size limit and the raw address come from `lib/html-post.ts`. Never write one of them
  a second time, and never write `allow-same-origin` outside a test that checks it is absent.
- Text in `/admin` is Vietnamese, as it is there today. Text for MCP is English. Existing color tokens only.
- No em dash in any text or comment you write. Nothing new in `.env`. Commit messages carry no attribution trailer.
- A test that calls a route handler starts with `// @vitest-environment node`.
- Each scenario step takes a screenshot of the state it names.

### Task 1: The column, the shared rules and the frame
**Depends on:** none
**Model:** sonnet
**Files:** `supabase/add_blogs_format_column.sql`, `lib/html-post.ts`, `lib/html-post.test.ts`, `lib/posts.ts`, `lib/posts.test.ts`, `lib/post-store.ts`, `lib/post-store.test.ts`, `components/html-post-frame.tsx`, `tests/components/html-post-frame.test.tsx`, `tests/helpers/fake-blogs.ts`, `scripts/e2e/fake-supabase.mjs`, `tests/e2e-fake-supabase.test.ts`

Everything the other tasks build on. Names and shapes are fixed:

```ts
// lib/html-post.ts: no React, no server-only import. The browser, the routes and the MCP tools all use it.
export type PostFormat = "normal" | "html";
export function toPostFormat(value: unknown): PostFormat;      // anything but "html" is "normal"
export const HTML_POST_SANDBOX: string;                        // the list in the spec
export const HTML_PAGE_HEADERS: Readonly<Record<string, string>>; // content type, CSP, nosniff, noindex
export const HTML_POST_MAX_BYTES: number;                      // 2 * 1024 * 1024
export function htmlPostBytes(html: string): number;           // UTF-8 bytes
export function rawHtmlPath(slug: string): string;             // "/raw/<slug>", each part encoded

// lib/posts.ts: UnifiedPost gets `format?: PostFormat`, SupabasePostFull gets `format: PostFormat`
export function getPublishedHtmlContent(slug: string): Promise<string | null>;

// lib/post-store.ts: PostRow gets `format?: string`, NewPost gets `format?: "html"`

// components/html-post-frame.tsx: the only <iframe> of an HTML post, public or preview
export function HtmlPostFrame(props: {
  title: string; src: string; className?: string; frameRef?: React.Ref<HTMLIFrameElement>;
}): React.JSX.Element;

// tests/helpers/fake-blogs.ts: a column in `missing` fails a select with 42703 and a write with PGRST204
createFakeBlogs(options?: { admin?: boolean; missing?: string[] }): FakeBlogs;
```

- `HtmlPostFrame` sets the sandbox, the white background and `color-scheme: light` itself, so the public page and the preview
  cannot differ.
- `getPostsWithPrivateNotes` names its columns today. It selects `*` from now on, so a missing `format` cannot fail it.
- The SQL file follows the style of its neighbours and is safe to run twice.
- `scripts/e2e/fake-supabase.mjs` gets the column, default `normal`.

Acceptance (tests in the files above):

- With `format` missing, and with every optional column missing, the public list and the admin lists return the same posts as
  today. A normal insert does not name `format`.
- `updatePost` with `format` in the patch leaves the row's format alone and writes the rest.
- `getPublishedSupabasePostBySlug` returns the content of an HTML post byte for byte, one that holds an
  `<aside data-private-note>` included. A normal post still loses its private notes.
- `getPublishedHtmlContent`: the exact content of a live HTML post, `""` for an empty one, `null` for a normal, draft, trashed
  or unknown post, `null` for every post when the column is missing, and a throw when the database fails.
- `getPostsWithPrivateNotes` leaves HTML posts out, and works with the column missing.
- One test fails if `allow-same-origin` is in the sandbox list, in the CSP header or in the rendered frame. The header has
  `sandbox` with the same list, and `frame-ancestors 'self'`.
- The rendered frame has the white background and `color-scheme: light`. Task 3's scenario step `html-post-page` shows the frame
  in the public page, and Task 8's `html-editor-layout` in the preview.

### Task 2: Create an HTML post from the list, and the rules of the API
**Depends on:** Task 1 (uses the format, the size limit and the new insert field)
**Model:** sonnet
**Files:** `app/api/posts/route.ts`, `app/api/posts/[id]/route.ts`, `tests/api-post-update.test.ts`, `app/admin/posts-browser.tsx`, `app/admin/posts-table.tsx`, `tests/admin-posts-html.test.tsx`, `scripts/e2e/steps/51-html-admin-list.mjs`

- `POST` takes `format`. `"html"` creates an HTML post of type `article`. Refused with a Vietnamese `error`: another
  value (400), `html` with type `guide` (400, code `html_guide`), content over the limit (413, code `too_large`, the message
  says the size and suggests the image button).
- `PUT` never writes `format`. On an HTML post it refuses `type: "guide"` and content over the limit, with the same
  answers. It reads the row only when the body could break one of the two.
- The New button of `/admin` opens a menu: `Bài thường` to `/admin/edit/new`, `Bài HTML` to `/admin/edit/new?format=html`.
  `+ new blog` in the toolbar stays as it is.
- An HTML post has a small `HTML` mark beside its title in the list, on a phone too, in the trash too.

Acceptance:

- API tests for each rule above; a normal post over the limit is still accepted; a normal `POST` and `PUT` work with the
  column missing; a `PUT` with `format` changes the other fields and not the format.
- Scenario `html-list-mark`: the list with a normal and an HTML post, then the trash view with one of each, both at 1280
  and 390 px; only the HTML ones have the mark.
- Scenario `html-list-new-menu`: the open menu, with both items and their addresses, at 1280 and 390 px.

### Task 3: The raw address and the public page
**Depends on:** Task 1 (uses the frame, the headers and the content reader)
**Model:** sonnet
**Files:** `app/raw/[...slug]/route.ts`, `tests/raw-html-route.test.ts`, `app/blog/[...slug]/page.tsx`, `app/blog/page.tsx`, `components/html-post-page.tsx`, `tests/blog-html-post.test.tsx`, `app/globals.css`, `scripts/e2e/hostile-page.mjs`, `scripts/e2e/steps/50-html-post.mjs`

- `GET /raw/<slug>`, as the spec's "The raw address" and "Public page" say.
- `/blog/<slug>` of an HTML post draws only the frame, under the bar. No reader shell, no progress, no scroll restore, no
  footer. The post's HTML is not in the page's own markup or payload.
- An HTML post that is featured on `/blog` has no read time.
- `scripts/e2e/hostile-page.mjs` holds the page that tries to break out, and the check that all its tries failed. Task 8 uses
  it on the preview.

Acceptance:

- Route tests: the body equals the stored text byte for byte (CRLF, a BOM, Vietnamese text, no final newline); every
  answer, the 404 too, carries `HTML_PAGE_HEADERS`; 404 for a normal, draft, trashed and unknown post and for a slug that does
  not decode; a database failure throws.
- Page tests: an HTML post renders the frame with `/raw/<slug>` and the post's title, and none of the reader shell; a
  normal post renders as before; `/blog` shows no read time for a featured HTML post.
- Scenario `html-post-page` (board `A-site-bar`): a post with the page of the board, at 1280 and 390 px, light and dark. The
  bar is there, no title block or footer, the page's colors are its own in both themes, the page reaches the bottom of
  the window.
- Scenario `html-post-one-scroll-bar`: a tall page, at 1280 and 390 px, logged out and as the admin with the toolbar, and
  after a click on the post in `/blog`. The window itself does not scroll, the frame does, and its last line can be reached.
- Scenario `html-post-featured`: the newest post is an HTML post, and a write has refreshed `/blog`. It is the featured one
  there, with its title, date and description and no read time.
- `html-post-page` also opens a page that sets no background: it is white in the light and in the dark theme.
- Scenario `html-post-isolated`, logged in as the admin: a page whose script tries `document.cookie`, `parent.document` and
  `/api/posts` with credentials. All three fail in the public page and in the raw address opened directly, and no
  request that carried a login reached the posts API from it.
- Scenario `html-post-links`: an in-page link scrolls inside the frame; `target="_top"` opens another post in the whole
  window; `target="_blank"` opens a tab where storage works; a script that sets `top.location` without a click moves nothing.
- Scenario `html-post-refresh`: a live post is changed through `PUT`, and the next visit shows the new text at once.
- Scenario `html-post-empty-and-gone`: an empty post shows the bar over an empty area; after unpublishing, the page and the
  raw address are 404.

### Task 4: Claude writes HTML posts through MCP
**Depends on:** Task 1 (uses the format, the size limit and the new insert field)
**Model:** sonnet
**Files:** `lib/mcp/post-tools.ts`, `lib/mcp/post-tools.test.ts`, `lib/mcp/server.ts`, `lib/stored-html.ts`, `lib/stored-html.test.ts`, `docs/claude-post-mcp.md`, `scripts/e2e/steps/30-mcp.mjs`

- `create_draft` takes exactly one of `markdown` and `html`. `update_post` takes at most one of `markdown`, `html` and
  `replacements`. The six tools stay six.
- On an HTML post: `html` replaces the whole text and is stored exactly as sent; `replacements` follow today's rule (each old
  text once, or nothing is written) with no safety list and no normalizing; `previous` returns the old text.
- Refused, each with a message that says what to send instead: `markdown` for an HTML post, `html` for a normal post,
  Markdown that starts with a doctype or an `<html>` tag, type `guide` for an HTML post, content over the limit also
  after replacements, `publish_post` on an HTML post that is empty.
- `list_posts`, `get_post` and every write say the `format`. `list_posts` works with the column missing.
- The descriptions state the limits listed in the spec under "Claude Code (MCP)" and "Builder's decisions, MCP". The document
  gets a short section on HTML posts, with the SQL file to run first.

Acceptance:

- A tool test for each rule above. The existing tests for normal posts pass unchanged, apart from the added `format` field.
- Scenario `mcp-html-post`: Claude creates an HTML draft with a script and a style in it, changes it with a replacement,
  publishes it, and `fake.blog(...)` holds the exact text; Markdown for it is refused.

### Task 5: Share the save logic and the header of the editor
**Depends on:** none
**Model:** sonnet
**Files:** `app/admin/edit/[id]/edit-post-client.tsx`, `app/admin/edit/[id]/use-post-saving.ts`, `app/admin/edit/[id]/editor-chrome.tsx`, `tests/post-saving.test.tsx`, `scripts/e2e/steps/21-editor-menu.mjs`

Move, do not rewrite: today's editor behaves the same after it, and keeps the comments that say why.

- `use-post-saving.ts` exports `usePostSaving(options)`: autosave, the local draft, the restore offer, the 409 state, the
  version, the button saves, delete, Ctrl+S, both leave guards and the "đang viết" pointer.
- `editor-chrome.tsx` exports what draws that state: `EditorHeader` (back, save status, a slot for the title, a slot
  before the more actions button, slots for the menu items, the save and publish buttons, the delete dialog),
  `SaveNotices` (the conflict notice and the restore banner), `LeaveDialog`, and the hook that makes a slug from the title
  until the slug is edited by hand.

Options of `usePostSaving` that Task 8 relies on, besides what today's editor needs:

```ts
newDraftSlot?: string;   // local draft slot of a post with no id yet; today's slot when left out
// A reason not to send the text on screen, or null. `publish` is null for an autosave.
refuse?: (publish: boolean | null) => string | null;
```

A refused autosave still writes the local draft, sends nothing, and shows the reason in the save status. A refused button
save sends nothing and shows the reason in a toast.

Acceptance:

- `tests/admin-editor-save.test.tsx` passes with no edit to it.
- Scenario steps of `20-admin-save.mjs` pass with no edit to the file (`--only 20`).
- Scenario `editor-menu`, in the new `21-editor-menu.mjs`: written first and passing on the untouched editor, then again after
  the move. The open menu; Copy Markdown and Copy text put the post on the clipboard; delete opens its dialog, Cancel keeps
  the post, and confirming puts it in the trash and goes back to `/admin`.
- Scenario `editor-leave`, in the same file and under the same rule: with unsaved text, the back arrow opens the leave dialog;
  stay, leave without saving, and save and leave each do what they say.
- New tests for `refuse` (autosave, button, sending again once the reason is gone) and for `newDraftSlot` (two new posts of
  different slots do not see each other's draft).

### Task 6: The code box
**Depends on:** none
**Model:** sonnet
**Files:** `package.json`, `pnpm-lock.yaml`, `components/html-code-box.tsx`, `tests/components/html-code-box.test.tsx`, `components/code-box-images.ts`, `components/code-box-images.test.ts`, `lib/image-files.ts`, `lib/image-files.test.ts`, `components/extensions/image-upload.ts`, `components/extensions/image-upload.test.ts`, `components/simple-editor.tsx`

Adds `@codemirror/state`, `@codemirror/view`, `@codemirror/commands` and `@codemirror/search`, and nothing else. No package already in
the lockfile changes its version.

```tsx
export type HtmlCodeBoxHandle = { insertImages: (files: File[]) => void };  // at the cursor
export function HtmlCodeBox(props: {
  value: string;                                      // a value that did not come from onChange replaces the text
  onChange: (value: string) => void;                  // only for an edit by the user
  upload: (file: File) => Promise<string | null>;     // null: it failed and said so itself
  handleRef?: React.Ref<HtmlCodeBoxHandle>;
}): React.JSX.Element;
```

- Behavior: the spec's "The code box", "Images" and "Builder's decisions, Code box". It fills its parent and follows the
  site's theme. Its accessible name is `Mã HTML`.
- `components/code-box-images.ts` holds the pending place and the insert as CodeMirror state, so it is tested without a view.
- `imageFilesFrom` moves to `lib/image-files.ts` with its tests. Today's editor imports it from there.
- The tag is `<img src="..." alt="">`. Several images go in together, in their order, one per line; one that fails is left out.

Acceptance:

- Tests on the state: the text does not change while an upload runs; the tag lands where the image was pasted after text was
  typed before that place and after it; one undo removes the tag and nothing else; a failed upload changes nothing.
- Tests on the text: tabs, trailing spaces, `&amp;`, composed and decomposed Vietnamese and a missing final newline all come
  back as they went in; mounting a text with CRLF does not call `onChange`.
- `components/html-code-box.tsx` and what it imports do not import TipTap.
- Task 8's scenario steps `html-editor-layout`, `html-editor-keyboard`, `html-editor-large-file` and `html-editor-images` show the
  box and its interactions in the real page.

### Task 7: The preview
**Depends on:** Task 1 (uses the frame and the headers)
**Model:** sonnet
**Files:** `app/raw-preview/route.ts`, `tests/raw-preview-route.test.ts`, `components/html-preview.tsx`, `tests/components/html-preview.test.tsx`, `components/navbar.tsx`, `components/anchor.tsx`, `tests/components/site-chrome.test.tsx`

```tsx
export function HtmlPreview(props: {
  html: string; title: string;
  fit: "desktop" | "actual";   // a 1280 x 860 window scaled to the pane, or the pane's real width
}): React.JSX.Element;
```

- `/raw-preview` and the frame follow the spec's "Builder's decisions, Preview". The shell and the component agree on one
  ready message; a frame gets the code once, and a later message from the page in it is ignored.
- The first text shows at once. Later changes show about half a second after the last one.
- `Navbar` takes what the preview needs (its own class names, the current page) and renders exactly as today without it.

Acceptance:

- Route test: the shell is static, carries `HTML_PAGE_HEADERS`, and holds nothing of any post.
- Component tests: no frame gets the code before it said it is ready; a message from another window is ignored; a second ready
  message sends nothing; quick changes make one new frame; the bar is inert; `desktop` fits a 696 x 716 pane at a scale of
  696 / 1280, and never goes above 1.
- `tests/components/site-chrome.test.tsx` still passes for the public bar.
- Task 8's scenario steps `html-editor-layout`, `html-editor-preview`, `html-editor-preview-isolated` and `html-editor-phone` show the
  preview in the real page.

### Task 8: The writing page
**Depends on:** Task 2 (creates the post through the API it changes and opens the page from its menu), Task 3 (its scenario opens the public page and uses the hostile page), Task 5, Task 6 (uses the code box), Task 7 (uses the preview)
**Model:** sonnet
**Files:** `app/admin/edit/[id]/page.tsx`, `app/admin/edit/[id]/edit-html-client.tsx`, `app/admin/edit/[id]/use-post-saving.ts`, `app/admin/edit/[id]/editor-chrome.tsx`, `tests/admin-html-editor.test.tsx`, `scripts/e2e/fake-supabase.mjs`, `tests/e2e-fake-supabase.test.ts`, `scripts/e2e/steps/52-html-editor.mjs`

- `page.tsx` opens the HTML page for an HTML post and for `new?format=html`, and today's editor for the rest.
- The page follows the board `A-code-beside-preview` and the spec's "The writing page" and "Builder's decisions, Writing page". It
  fills the window beside the admin rail, and the window does not scroll. The notices sit between the header and the fields.
- Header: the image button beside the more actions button, `Copy HTML` and delete in the menu. Fields: `Tiêu đề`, `Mô tả`,
  `Đường dẫn` with `/blog/` before it, `Tag`, with today's length limits.
- `refuse`: a page over the limit, with its size and the advice to use the image button; publishing while the box is empty.
- The code box and the preview load only on this page. On a phone the box stays mounted behind the preview tab, so undo
  survives, and the preview runs only while its tab is open.
- `fake-supabase.mjs` gets the upload to `blog-images`, its public address, and a way to make the next upload fail.

Acceptance:

- Tests: which page opens for a normal post, an HTML post, `new` and `new?format=html`; the request bodies of a new and of an
  existing HTML post; both refusals send nothing; a new HTML post does not get the draft of a new normal post.
- Scenario `html-editor-layout` (board `A-code-beside-preview`): the page of the board at 1440 x 900, dark and light. Code left,
  preview right with the bar over it, line numbers, one row of fields, the window does not scroll.
- Scenario `html-editor-preview`: typing changes the preview without a save; the page inside sees a width of 1280; an in-page
  link scrolls inside the preview; Back still leaves the page after five updates.
- Scenario `html-editor-preview-isolated`: the page of `scripts/e2e/hostile-page.mjs`, unsaved, in the preview. All its tries fail.
- Scenario `html-editor-saves`: a draft saves itself, and the row holds the exact text; a live post saves itself only on this
  computer; after Save the public page shows the new text at once.
- Scenario `html-editor-conflict`: the post changes elsewhere; the notice shows, nothing more is sent, and after the reload the
  banner gives the typed code back.
- Scenario `html-editor-menu-and-leave`: the open menu has no Copy Markdown; Copy HTML puts the exact code on the clipboard;
  delete opens its dialog and moves the post to the trash; with unsaved code, the back arrow opens the leave dialog, and
  save and leave stores the code.
- Scenario `html-editor-new`: from the New menu, the empty box with its hint; Publish is refused with a message; after pasting a
  page, Save Draft creates one row with format `html` and the address becomes `/admin/edit/<id>`.
- Scenario `html-editor-too-large`: a page over 2 MB shows its size and is not sent, by the button and by autosave.
- Scenario `html-editor-images`: an image pasted while the owner goes on typing elsewhere lands at the paste place, and one undo
  removes it; the button and a drop work too; a failed upload shows a message and changes nothing; no save made during an
  upload holds an address that is not there yet.
- Scenario `html-editor-keyboard`: Tab indents; Escape then Tab leaves the box; Ctrl+S saves; the box's own find finds a line
  that is not on screen.
- Scenario `html-editor-large-file`: 5000 lines open, and typing takes under 100 ms a key on average.
- Scenario `html-editor-phone`: at 390 px the tabs `Viết` and `Xem trước`, each open once; the page in the preview sees the real
  width; undo still works after a visit to the preview.
