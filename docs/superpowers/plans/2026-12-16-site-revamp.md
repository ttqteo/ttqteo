# Bring the new home style to every page

**Goal:** Every public page a reader can reach (top bar, footer, blog, posts, series, tags, lab, about, 404, and the
frame of projects and research) looks like the home page, while home, `/admin` and the editor stay as they are.

**Architecture:** Task 1 lands the shared base: a page frame that opts a page out of the shell's 720 px column through
a `:has()` rule (the way home already does), the Written row, the date and read-time helpers, two type tokens, the
contact data, and the browser-scenario helpers. Tasks 2 to 6 then restyle one area each, in parallel, on that base.
Every design call beyond the spec is in the spec's "Builder's decisions" section.

**Spec:** `docs/superpowers/specs/2026-12-16-site-revamp-build-design.md`
**Verify:** `if [ -n "$ARC_VERIFY_CHANGED" ]; then CI=1 node node_modules/vitest/vitest.mjs related --run --passWithNoTests --reporter=dot --pool=threads $(tr -d '\r' < "$ARC_VERIFY_CHANGED" | grep -E '\.(ts|tsx|mjs)$' | while read -r f; do [ -f "$f" ] && printf '%s ' "$f"; done); else CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4; fi`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Final:** `node scripts/e2e/run.mjs`
**Prototype:** D:\ttqspace\ttqteo\.superpowers\design\site-revamp\project

At a merge, Verify runs the unit tests that import a changed file; in the final stage it runs the whole suite. No task
changes `package.json` or the lockfile, so no Setup is needed.

The boards show the dark theme at 1280 px. Their `q.` logo and `chương 4` are placeholders (the spec says so): the logo
is the avatar disc and the chapter label is `chapter 1.4`.

## Rules for every task

- Read the spec, including its "Builder's decisions" section, and open the board your task names
  (`D:\ttqspace\ttqteo\.superpowers\design\site-revamp\project\*.dc.html`, plain HTML with inline styles) before you
  start. Where the board and the spec differ, the spec wins.
- Read the page for what you use in `node_modules/next/dist/docs/` before writing Next.js code.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. The scenario runner builds with
  `next build` against a fake. Never push, deploy, or touch the real Supabase project. For a dev server use
  `node node_modules/next/dist/bin/next dev --webpack` (Turbopack 404s post pages on this machine).
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
  Run only your own scenario steps while you work: `node scripts/e2e/run.mjs --only <file prefix>`, then
  `--skip-build` to rerun them on the same build.
- Use the existing tokens (`brand`, `ink-soft`, `panel`, `inverse`, `border`, `muted-foreground`) and type sizes
  (`text-scene`, `text-lane`, `text-hail`, and Task 1's `text-title`, `text-feature`). No new hex or rgb value.
  Titles `font-serif font-light`; dates, counts and small labels `font-mono text-xs` or `text-[13px]`; hover and the
  current item in `brand`. Thin rules separate things: no cards, boxes, badges or rounded chips.
- No `.reveal` class and no `RevealRoot` outside home: rows on other pages show at once.
- Every page you touch must work in light and dark and at 390 px wide with no sideways scroll.
- Interface text on the in-scope pages is English. Post titles, bodies, descriptions, series names and page subtitles
  stay as written. No em dash in any text or code comment you write.
- Do not change how home looks, or anything under `app/admin`. Use the shared pieces from Task 1 rather than
  restyling a title, a row or a date by hand.
- Never commit `AGENTS.md` or `CLAUDE.md` if `next dev` writes them. Commit messages carry no attribution trailer.
- `vitest.config.ts` runs tests in happy-dom. A test that renders an async server component awaits it first
  (`render(await Page(props))`) and mocks its data module with `vi.mock`.

### Task 1: Shared base: frame, row, dates, read time, tokens, scenario helpers
**Depends on:** none
**Model:** sonnet
**Files:** `tailwind.config.ts`, `app/globals.css`, `app/blog/layout.tsx`, `app/page.tsx`, `lib/display-date.ts`, `lib/display-date.test.ts`, `lib/read-time.ts`, `lib/read-time.test.ts`, `lib/markdown.ts`, `lib/markdown.test.ts`, `lib/guides.ts`, `lib/guides.test.ts`, `data/contact.ts`, `components/page-frame.tsx`, `components/portfolio/WrittenRow.tsx`, `components/portfolio/scenes/WrittenScene.tsx`, `components/portfolio/scenes/ContactScene.tsx`, `tests/components/page-frame.test.tsx`, `tests/components/home-unchanged.test.tsx`, `scripts/e2e/fake-supabase.mjs`, `scripts/e2e/run.mjs`, `scripts/e2e/looks.mjs`, `scripts/e2e/steps/40-home.mjs`

Everything Tasks 2 to 6 build on. Before you edit `WrittenScene` or `ContactScene`, render each with fixed props through
`renderToStaticMarkup` and keep the strings: `tests/components/home-unchanged.test.tsx` asserts the markup after your
change equals them, class order included.

Interfaces other tasks rely on (names and shapes are fixed):

- `tailwind.config.ts` `fontSize`: `title` = `["clamp(2.25rem, 4.6vw, 4rem)", { lineHeight: "1.05", letterSpacing: "-0.025em" }]`,
  `feature` = `["clamp(2rem, 4.2vw, 3.25rem)", { lineHeight: "1.05", letterSpacing: "-0.02em" }]`.
- `app/globals.css`: the home rule that widens `main` also applies to `body:has(.page-frame) main`; new rule
  `body:has(.own-footer) .site-footer { display: none; }`. Nothing else in the file changes.
- `lib/display-date.ts`: `displayDate(value: string): string` gives `20 Oct 2026`. An ISO timestamp reads in UTC; a bare
  `YYYY-MM-DD` or legacy `DD-MM-YYYY` is read from its digits without `Date`, so no time zone can shift it.
  `app/page.tsx` drops its own `formatDate` for it (same output).
- `lib/read-time.ts`: `WORDS_PER_MINUTE = 200` and `readMinutes(text: string): number`, `max(1, ceil(words / 200))`,
  where words are runs of Unicode letters or digits after HTML tags and markdown link and image targets (`](...)`) are
  dropped.
- `lib/read-time.ts` also exports `readMinutesOfMdx(raw: string): number`: the frontmatter dropped (gray-matter), then
  `readMinutes`.
- `lib/markdown.ts`: `getBlogReadMinutes(slug: string): Promise<number | null>`, `readMinutesOfMdx` of the file
  `getBlogForSlug` reads; `null` when there is no such file.
- `lib/guides.ts`: `chapterNumber(groups: SectionGroup[], slug: string): string | null`, `"<section>.<chapter>"`
  counted from 1 in the order `groupChapters` returns (the Other section last), `null` when the slug is not there.
- `data/contact.ts`: `EMAIL` (`ttuquang282@gmail.com`), `GITHUB_URL`, `LINKEDIN_URL`, and `SIGNATURE`
  (`ttqteo v<version from package.json> · make it work, then make it right.`). `ContactScene` uses them.
- `components/page-frame.tsx`:
  - `PageFrame({ children, className? })`: a `div` with class `page-frame`, `mx-auto w-full max-w-[1280px]`, `GUTTER`
    (from `components/portfolio/scenes/Scene.tsx`), top padding stepping up to 72 px, 96 px at the bottom;
    `className` is merged in.
  - `PageTitle({ title, count?, subtitle? })`: a `header` holding an `h1` in `font-serif text-scene font-light`, the
    count in mono `text-[13px]` `text-muted-foreground` on the right of the title row (wrapping under it on a phone, as
    on the Blog board), and the subtitle as one serif `ink-soft` line under it.
  - `BackLink({ href, children })`: a mono `text-[13px]` link reading `← {children}`, at least 44 px tall, `brand` on
    hover.
- `components/portfolio/WrittenRow.tsx`: `WrittenRow({ href, meta, title, description?, className? })` renders the
  `li` and link of today's `WrittenScene` row (180 px mono `meta` column, serif title, arrow, hairline on top, `brand`
  on hover). With a `description`, a serif `ink-soft` line sits under the title and does not turn orange on hover.
  `className` goes on the `li`. `WrittenScene` renders its rows through it.
- `ContactScene({ reveal = true }: { reveal?: boolean })`: with `reveal={false}` none of its elements carries
  `reveal`.
- `app/blog/layout.tsx` is deleted (padding now comes from the frame).
- `scripts/e2e/run.mjs`: `ctx.shot(name, { fullPage: true })` takes a full-page screenshot. Nothing else changes.
- `scripts/e2e/looks.mjs` (not under `steps/`, so the runner does not load it as a step file):
  `shootLooks(ctx, name, { path, ready })` visits `path` four times (1280 x 800 light, 1280 x 800 dark, 390 x 844
  light, 390 x 844 dark, the theme set with `page.emulateMedia({ colorScheme })` before the visit), awaits
  `ready(page)` each time, takes a full-page shot named `<name> <width> <theme>`, throws when a 390 px page scrolls
  sideways, and puts the viewport back to 1280 x 800. `hydrated(locator)` waits until the element carries React's
  `__reactProps$` key (as the private helper in `scripts/e2e/steps/30-mcp.mjs` does), so a click is not lost before
  hydration. Every new step calls it before clicking a client control.
- `scripts/e2e/fake-supabase.mjs`: three more `BASELINE_BLOGS` rows after the existing one (which stays first):
  `E2E chapter: caching` (slug `e2e-chapter-caching`, `type` `guide`, `tags` `system-design`, `guide_section`
  `concepts`, `guide_order` 1, a description, a body with two `h2`s, created 2026-11-20, updated 2026-11-22),
  `E2E chapter: queues` (slug `e2e-chapter-queues`, same series and section, `guide_order` 2, created 2026-11-21),
  and `E2E field note` (slug `2026/11/25/e2e-field-note`, `type` `article`, `tags` `system-design`, created
  2026-11-25). Then 18 published articles with no tags and no description, `E2E archive post 01` to `18` (slugs
  `2024/01/<nn>/e2e-archive-<nn>`, created one a day from 2024-01-01), so `/blog` has a second page. All rows have
  fixed ids in the `b0000000-...` pattern.
- `scripts/e2e/fake-supabase.mjs` gains `delay(prefix, ms)`: until the next `reset()`, every answer to a request whose
  path starts with `prefix` waits `ms` first. It lets a step see the loading state of a page rendered on demand.

Acceptance:

- `lib/display-date.test.ts`: `2026-10-20T09:00:00Z` → `20 Oct 2026`; `2026-12-01T23:30:00+00:00` → `1 Dec 2026`;
  `2026-01-01T00:30:00+07:00` → `31 Dec 2025` (UTC); `2025-05-31` and `31-05-2025` → `31 May 2025`. (Setting `TZ` in a
  test proves nothing: worker threads ignore it.)
- `lib/read-time.test.ts`: 400 words of HTML → 2; 401 → 3; an empty body → 1; tag names and attribute values are not
  counted; a markdown link counts its text and not its URL; Vietnamese text counts each syllable as a word;
  `readMinutesOfMdx` does not count frontmatter words.
- `lib/markdown.test.ts`: `getBlogReadMinutes("2025_05_31")` equals `readMinutesOfMdx` of that file's text, and an
  unknown slug gives `null` (mock `next-mdx-remote/rsc` if importing it fails under happy-dom).
- `lib/guides.test.ts`: `chapterNumber` gives `1.1`, `1.2` and `2.1` across two sections, numbers a chapter in the Other
  section after the named ones, and gives `null` for an unknown slug.
- `tests/components/page-frame.test.tsx`: `PageFrame` carries `page-frame` and merges `className`; `PageTitle` renders
  an `h1` with the title, and the count and subtitle only when given; `BackLink` reads `← blog` and links to its href;
  `WrittenRow` renders the meta, title and href, adds the description line only when given, and puts `className` on
  the `li`.
- `tests/components/home-unchanged.test.tsx`: `WrittenScene` and `ContactScene` (no props) render exactly the markup
  captured before the change; `ContactScene reveal={false}` renders no `reveal` class.
- Scenario step `home-unchanged` (`scripts/e2e/steps/40-home.mjs`): `shootLooks` on `/`, ready when the `Written`
  heading and `Say hello` show; asserts the three Written rows link to `/blog/...` and the site navbar and footer are
  hidden on home.
- Scenario step `fake-delay` (in `40-home.mjs`): with `fake.delay("/rest/v1/blogs", 1500)`, a request to the fake's
  `blogs` table takes at least 1.5 s, and after `fake.reset()` it does not.
- The whole existing scenario (`node scripts/e2e/run.mjs`, steps 00 to 30) still passes with the new baseline rows.
- Check passes.

### Task 2: Top bar and footer
**Depends on:** Task 1 (uses `data/contact.ts`, `shootLooks` and `hydrated`)
**Model:** sonnet
**Files:** `components/navbar.tsx`, `components/leftbar.tsx`, `components/anchor.tsx`, `components/footer.tsx`, `components/portfolio/AvatarDisc.tsx`, `components/portfolio/scenes/SceneBar.tsx`, `tests/components/sheet-leftbar.test.tsx`, `tests/components/site-chrome.test.tsx`, `scripts/e2e/steps/41-chrome.mjs`

Board: either (both draw the bar and the footer). Spec sections "Top bar" and "Footer".

- `components/portfolio/AvatarDisc.tsx`: `AvatarDisc({ href, label })`, today's SceneBar disc (avatar in a white disc,
  ring, `brand` ring on hover). `SceneBar` uses it with `href="#top"`, and its rendered markup stays the same (capture
  it before the change, as Task 1 did for `WrittenScene`).
- `Navbar` stays a server component and keeps the `site-navbar` class and the `h-14` height. Full width with `GUTTER`,
  a hairline under it, the disc on the left (`href="/"`, label `ttqteo, home`); on the right the six links of
  `NAVLINKS` in mono `text-xs` (from `md` up), then the theme toggle, then the phone menu (below `md`).
- `Logo` (still exported, used by the sheet header) becomes the disc. `NavMenu` marks the current page through `Anchor`
  with `text-brand`; `Anchor` adds `aria-current="page"` to a matched link.
- The phone menu keeps its sheet; its trigger reads `menu` in mono, and its links are light serif, `brand` when
  current and on hover.
- `Footer`: one line under a hairline, `GUTTER` padding: `SIGNATURE` in mono `text-xs` on the left, `github` and
  `email` (`GITHUB_URL`, `mailto:` + `EMAIL`) in mono on the right, each at least 44 px tall. The quotes, the random
  pick and the two columns go.

Acceptance:

- `tests/components/site-chrome.test.tsx` (mock `next/navigation`'s `usePathname`): on `/blog/x` the six links render
  in order, `blog` has `aria-current="page"` and `text-brand`, the others neither; the logo links to `/`; `Footer`
  shows `SIGNATURE` and links to `GITHUB_URL` and `mailto:ttuquang282@gmail.com`; `SceneBar` renders the markup
  captured before the change.
- `tests/components/sheet-leftbar.test.tsx` still passes (update only what the new trigger styling makes untrue, and
  keep its three invariants).
- Scenario step `chrome-public-page` (`scripts/e2e/steps/41-chrome.mjs`): `shootLooks` on `/projects`; the `projects`
  link has `aria-current="page"`; the footer shows the signature and both links; clicking `Toggle theme` at 1280 px
  flips the `dark` class on `<html>` (shot after).
- Scenario step `chrome-phone-menu`: at 390 px, `menu` opens the sheet with the six links (shot), and a link takes you
  to its page.
- Scenario step `chrome-admin`: logged in as the admin, `/admin` shows the admin toolbar and no site bar (shot); the
  editor of the baseline post opens at `/admin/edit/<id>` (shot); `/projects` as the admin shows the toolbar above the
  site bar (shot); there, after the page has hydrated, focus mode's shortcut (a `keydown` with `key: "f"`,
  `ctrlKey` and `shiftKey` on `window`, the event `components/contexts/focus-mode-context.tsx` listens for) hides the
  admin toolbar and the site bar, and `body` gets `focus-mode` (shot); the shortcut again brings both back.
- Every click in these steps waits on `hydrated(locator)` first.
- Check passes.

### Task 3: Post page
**Depends on:** Task 1 (uses `PageFrame`, `BackLink`, `displayDate`, `readMinutes`, `getBlogReadMinutes`, `chapterNumber`, `text-title`, `shootLooks`, `hydrated`, `fake.delay` and the baseline chapters)
**Model:** sonnet
**Files:** `components/reader-article.tsx`, `components/reader-article-skeleton.tsx`, `components/reader-controls.tsx`, `components/toc-observer.tsx`, `app/blog/[...slug]/page.tsx`, `app/series/[topic]/[...slug]/page.tsx`, `app/layout.tsx`, `lib/post-meta.ts`, `lib/post-meta.test.ts`, `scripts/e2e/steps/42-post.mjs`

Board: `A-title-frame.dc.html`. Spec section "Post page" and the builder's decisions under "Post page".

- `ReaderArticle` renders inside `PageFrame`, keeping today's body column, contents rail (`TocObserver`), reader
  settings, progress tracking, scroll restore and scroll-to-top. Its props take a `description` and the meta row items
  in place of the old `meta` slot; the shape is yours.
- Order: `BackLink` (`blog`, or the series name in lowercase) with the header action on the right; the `h1` in
  `font-serif text-title font-light`; the description in serif `ink-soft` when there is one; the mono meta row
  (Builder's decisions give the order), tags as `#tag` links to `/tags/<tag>` in the same row; then the body under a
  hairline. The cover image stays above the body. The author line, the `Authors` component and the avatar import go.
- `lib/post-meta.ts` holds the row rules as pure functions the two pages call: a blog post's updated label (database
  post: shown when `updatedAt` is a day or more after `createdAt`; MDX: shown when frontmatter declares `updated`), and
  the items of each row with `displayDate` and `<n> min read`. Read time: `getBlogReadMinutes(slug)` for MDX,
  `readMinutes(content)` for a database post or chapter.
- The chapter page gets its number from `chapterNumber(groupChapters(all, series), slug)` and keeps its prev and next
  links, in mono.
- Body headings `h1` to `h4`: `font-serif font-normal`, whatever font the reader picks, set on the reader wrapper (not
  in `PostBody` or `Typography`, which the editor preview also renders).
- Contents rail: a mono `contents` label, links in mono `text-xs`, the current heading in `brand`.
- Reader settings trigger: a mono `Aa`; same menu, same place, same `Reader settings` label.
- `ReaderArticleSkeleton` takes the new shape inside `PageFrame`, with no avatar circle, and carries
  `data-reader-skeleton` so a step can find it.
- `app/layout.tsx`: Newsreader's `subsets` become `["latin", "vietnamese"]` (the 64 px titles are often Vietnamese).
  Nothing else in the layout changes.
- Leave the code-block and diagram controls of the body (`components/post-html.tsx`, `components/mermaid-diagram.tsx`)
  as they are (spec, Builder's decisions).

Acceptance:

- `lib/post-meta.test.ts`: database post updated 23 hours after creation shows no updated item, 24 hours shows
  `updated <date>`; MDX shows `updated` only when frontmatter declares it; a blog row is
  `[date, (updated), "<n> min read"]` in that order; a chapter row starts `chapter 1.4 · system design` and carries
  `updated <date>` from `updatedAt`; dates read `20 Oct 2026`.
- `node scripts/e2e/run.mjs --only 00` still passes (the `h1` keeps the title).
- Scenario step `post-page-blog` (`scripts/e2e/steps/42-post.mjs`): `shootLooks` on the baseline post
  (`/blog/2026/12/01/e2e-baseline-post`); its description, `1 Dec 2026`, `1 min read` and a `#e2e` link to
  `/tags/e2e` show; no avatar; the rail shows `contents` and `Baseline heading`; `← blog` links to `/blog`.
- Scenario step `post-page-chapter`: `shootLooks` on `/series/system-design/e2e-chapter-caching`; `chapter 1.1` and
  `updated 22 Nov 2026` show; `← system design` links to the hub; the next link leads to `E2E chapter: queues`.
- Scenario step `post-page-reader-settings`: on the baseline post at 1280 px, `Reader settings` → `Sans (Inter)` puts
  `font-sans` on `[data-reader-content]` while the body `h2` stays serif (shot); the contents toggle sets
  `html[data-toc-expanded="0"]` and back to `"1"` (shot each). Each click waits on `hydrated(locator)` first.
- Scenario step `post-page-mdx`: `shootLooks` on `/blog/2025_05_31`, an MDX post with a Vietnamese title; the `h1`
  `Áp lực thời đại AI` is in the serif family (its computed `font-family` starts with the Newsreader family the
  layout loads), its description, `31 May 2025`, a `min read` item and `#ai` show, and no author line or avatar.
- Scenario step `post-page-loading`: seed two published posts that are not in the build, call
  `fake.delay("/rest/v1/blogs", 5000)`, and visit each with `waitUntil: "commit"`, one at 1280 px and one at 390 px:
  `[data-reader-skeleton]` shows inside `.page-frame` with no rounded avatar element in it (shot each), and the post's
  `h1` replaces it once the fake answers.
- Check passes.

### Task 4: Blog list and tags
**Depends on:** Task 1 (uses `PageFrame`, `PageTitle`, `BackLink`, `WrittenRow`, `displayDate`, `readMinutes`, `getBlogReadMinutes`, `text-feature`, `shootLooks`, `hydrated` and the baseline and archive rows)
**Model:** sonnet
**Files:** `app/blog/page.tsx`, `app/blog/loading.tsx`, `app/blog/components/blog-index.tsx`, `app/blog/components/featured-post.tsx`, `components/post-year-list.tsx`, `lib/index-entries.ts`, `lib/index-entries.test.ts`, `tests/components/blog-index.test.tsx`, `tests/components/blog-loading.test.tsx`, `app/tags/page.tsx`, `app/tags/[tag]/page.tsx`, `scripts/e2e/steps/43-blog-tags.mjs`

Board: `Blog.dc.html`. Spec section "Lists" (Blog, Descriptions and subtitles, Tags) and the builder's decisions under
"Lists".

- `lib/index-entries.ts`: replace `toIndexEntry` with `toPostRow(post)` returning
  `PostRow = { date: string; year: number; createdAt: string; title: string; description?: string; href: string; tags: string[]; readMinutes?: number }`
  (`date` from `displayDate`, `year` the UTC year, `href` from `hrefForPost`), and add
  `pickFeatured(rows, activeTag): { featured: PostRow | null; rest: PostRow[] }` (the row with the latest `createdAt`
  when no tag is active, `null` otherwise; `rest` keeps the input order without it). `toIndexEntry` has no other
  caller once the two pages move.
- `components/post-year-list.tsx`: `PostYearList({ rows })`, no hooks so a client and a server page can both render it:
  one section per year, newest first, the year as an `h2` in `font-serif text-lane font-light`, rows as `WrittenRow`
  with the date in the `meta` column.
- `/blog`: `PageFrame`, `PageTitle` (`Blog`, `<n> posts`, today's subtitle). The page computes `readMinutes` for the
  newest post only (`getBlogReadMinutes` for MDX, the post's content through `getPublishedSupabasePostBySlug` for the
  database) and passes the rows to `BlogIndex`.
- `BlogIndex` keeps its client-side tag filter, URL sync and 20-per-page paging. Filter row and paging as in the
  builder's decisions, mono, active item in `brand`. Then the featured post (`featured-post.tsx`) on page 1 with no
  tag: a link labelled `Latest post: <title>`, date column `latest` (`brand`), the date and `<n> min read`, the title in
  `font-serif text-feature font-light`, the description when there is one, and `read →`. Then `PostYearList` of the
  page. Empty filter: `No posts tagged <tag>.`
- `app/blog/loading.tsx`: a skeleton of this layout inside `PageFrame`. `/blog` is static, prerendered and prefetched
  whole, so no browser step can show this state; a unit render covers it (spec, Builder's decisions).
- `/tags` and `/tags/<tag>` as in the builder's decisions, with `PageFrame`, `PageTitle`, `BackLink`, `WrittenRow` and
  `PostYearList`.

Acceptance:

- `lib/index-entries.test.ts`: `toPostRow` gives `4 Jan 2026`, year 2026, the `/blog` and `/series` hrefs, and
  lowercase tags; `pickFeatured` picks the newest even when it is not first, returns `null` and every row when a tag is
  active, returns `null` for an empty list, and leaves the featured row out of `rest`.
- `tests/components/blog-index.test.tsx` (updated to `PostRow`): today's filter tests still hold (one button per tag
  with its count, filtering, clearing, the URL, a tag from the URL, `aria-pressed`, no filter group when nothing is
  tagged, found by the label `Filter by tag`); the featured post shows with no tag and is not repeated in the rows; it
  is gone while a tag is active; `all <n>` clears the filter; 25 posts make two pages and `next →` shows the rest.
- `tests/components/blog-loading.test.tsx`: the `/blog` loading state renders inside `.page-frame`, with a title bar
  and row bars, no `reveal` class and no rounded avatar element.
- Scenario step `blog-list` (`scripts/e2e/steps/43-blog-tags.mjs`): `shootLooks` on `/blog`; the featured link is
  `Latest post: E2E baseline post` with `latest` and `1 min read`; `E2E field note` shows under a `2026` heading and
  the baseline title is not repeated in the rows.
- Scenario step `blog-tag-filter`: clicking the `e2e` filter hides the featured post and sets `?tag=e2e` (shot);
  `all` brings it back (shot).
- Scenario step `blog-empty-tag`: `shootLooks` on `/blog?tag=nope`; `No posts tagged nope.` shows and the featured post
  does not.
- Scenario step `blog-paging`: on `/blog`, `next →` shows page `2 / 2` with the oldest archive posts under a `2024`
  heading and no featured post (shot at 1280 and at 390); `← prev` brings page 1 and the featured post back (shot).
- Every click in these steps waits on `hydrated(locator)` first.
- Scenario step `tags-index`: `shootLooks` on `/tags`; the `system-design` row shows its count and `series`.
- Scenario step `tag-page`: `shootLooks` on `/tags/system-design`; `← all tags`, `#system-design`, the series row with
  its description, and the two chapters linking to `/series/system-design/...` show.
- Check passes.

### Task 5: Series pages
**Depends on:** Task 1 (uses `PageFrame`, `PageTitle`, `WrittenRow`, `chapterNumber`, `displayDate`, `shootLooks` and the baseline chapters)
**Model:** sonnet
**Files:** `app/series/page.tsx`, `app/series/[topic]/page.tsx`, `tests/series-pages.test.tsx`, `scripts/e2e/steps/44-series.mjs`

Board: `Blog.dc.html` (rows and headings). Spec section "Series" and the builder's decisions under "Lists".

- `/series`: `PageFrame`, `PageTitle` (`Series`, `<n> series`, today's subtitle), one `WrittenRow` per series:
  `<n> chapters` or `coming soon` in the meta column, the series description as the second line.
- Hub: `PageFrame`, `PageTitle` (the series title, `<n> chapters`, the series description as the subtitle); each
  section an `h2` in `font-serif text-lane font-light` with its chapters as `WrittenRow`s, the meta column holding
  `chapterNumber(groups, slug)` and the chapter description as the second line; `No chapters yet.` when there are
  none; the field notes block (`Field notes`, `Related posts from the blog.`, rows dated with `displayDate`).

Acceptance:

- `tests/series-pages.test.tsx` (mock `@/lib/posts`): `/series` shows each series with `<n> chapters`, and
  `coming soon` for one with none; the hub numbers chapters `1.1`, `1.2` and `2.1` by section order, shows a
  chapter's description under its title, shows `No chapters yet.` with no chapters, and lists field notes newest first
  with `20 Oct 2026`-style dates; no Vietnamese interface label is left (`chương`, `sắp có`, `Chưa có`).
- Scenario step `series-index` (`scripts/e2e/steps/44-series.mjs`): `shootLooks` on `/series`; `System Design` shows
  `2 chapters` and `Java Core`, which has no chapters in the fake, shows `coming soon`.
- Scenario step `series-hub`: `shootLooks` on `/series/system-design`; `Core Concepts` heads `1.1 E2E chapter:
  caching` (with its description) and `1.2 E2E chapter: queues`; `Field notes` lists `E2E field note`; a chapter row
  leads to the chapter page.
- Scenario step `series-hub-empty`: `shootLooks` on `/series/java-core`; `No chapters yet.` shows under the title.
- Check passes.

### Task 6: About, lab, 404, projects and research
**Depends on:** Task 1 (uses `PageFrame`, `PageTitle`, the `reveal` option of `ContactScene`, the `own-footer` rule and `shootLooks`)
**Model:** sonnet
**Files:** `app/about/page.tsx`, `app/about/layout.tsx`, `components/portfolio/CurrentlyBlock.tsx`, `app/lab/page.tsx`, `app/not-found.tsx`, `app/projects/page.tsx`, `app/research/page.tsx`, `tests/about-and-404.test.tsx`, `scripts/e2e/steps/45-pages.mjs`, `scripts/e2e/steps/30-mcp.mjs`

Spec sections "About", "Lab and Projects", "404", and the builder's decisions under "Pages and copy".

- `/about`: delete `app/about/layout.tsx`. The page root carries `own-footer`; inside it a `PageFrame` with
  `PageTitle` (`About`), the intro in serif, the Currently block, Education and Skills as rows with mono labels in a
  180 px left column (years for Education, the group name for Skills), and after the frame, at full width,
  `<ContactScene reveal={false} />`. The Contact list goes.
- `CurrentlyBlock` (only `/about` uses it): a mono `currently` label and its lines, no em-dash bullets.
- `/lab`, `/projects`, `/research`: `PageFrame` and `PageTitle` with today's titles and subtitles (projects adds
  `<n> projects`; research keeps `last updated`); the content below does not change, and `IndexTable` is not edited.
- `app/not-found.tsx`: `PageFrame`, `PageTitle` (`Not found`), the line `There is no page at this address.`, and mono
  links `← home` (`/`) and `blog →` (`/blog`). No button, no `404` display, no "Oops".
- `scripts/e2e/steps/30-mcp.mjs` reads the old 404: `expectNoPage` waits for the text `Page not found` and expects no
  `h1`. Change only that helper: it waits for the `h1` `Not found`, checks that this is the only `h1` (so no post
  shows), and keeps its `noindex` check.

Acceptance:

- `tests/about-and-404.test.tsx`: `/about` has the `own-footer` marker, an `h1` `About`, Education and Skills rows,
  `Say hello` with the email, GitHub and LinkedIn links, no `reveal` class, and no `Contact` heading; the 404 page has
  an `h1` `Not found`, links to `/` and `/blog`, and no `Oops`.
- Scenario step `about-page` (`scripts/e2e/steps/45-pages.mjs`): `shootLooks` on `/about`; the site footer is hidden,
  the contact scene spans the full width (its box as wide as the viewport) and `linkedin/ttqteo` shows.
- Scenario step `lab-page`: `shootLooks` on `/lab`; the `mindmap renderer` row shows.
- Scenario step `projects-and-research`: `shootLooks` on `/projects` (title and project count) and on `/research`.
- Scenario step `not-found-page`: `shootLooks` on `/no-such-page`; the response is 404, `Not found` and both links
  show.
- `node scripts/e2e/run.mjs --only 30` passes with the new 404 page.
- Check passes.
