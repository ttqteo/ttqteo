# Bring the new home style to every page

Status: approved by the owner; the builder's decisions are in the last section
Date: 2026-12-16
Canvas: `.superpowers/design/site-revamp/project/` in the main checkout (boards `A-title-frame.dc.html`, `Blog.dc.html`)

Items marked **Agent's call** were decided by the agent. The owner confirmed every part of this design. Items marked
**left to the builder** are settled in "Builder's decisions" at the end.

## Goal

The home page (commit `ffd9afb`) has a new style. Every other page still uses the old one, and a post page looks half
changed: the body is the new serif, but the title, the author line and the top bar are the old sans. After this work,
every page a reader can reach looks like one site.

## Scope

In: the top bar and footer on every page, the blog list, post pages (blog and series chapters), `/series`, the series
hub, `/lab`, `/tags` and `/tags/<tag>`, `/about`, the 404 page, and the frame of `/projects` and `/research` (their
content was already redone with home).

Out: home itself, `/mindmap`, `/tldraw`, `/docs` (already 404 on the live site), `/test-wake-up`, and every `/admin`
page. The admin pages share the root layout, so they must still look and work as today.

## Language of the labels

Owner's decision: every label on the in-scope public pages is English, like home (for example `5 posts`, `latest`,
`read →`, `contents`, `updated`, `Not found`, `all tags`). Today's Vietnamese labels (`bài viết`, `tất cả tag`,
`Xuất bản ngày`, `Cập nhật ngày`, `Chưa có chương nào`) become English. Post titles, bodies, descriptions and series
names stay in the language they are written in. Dates use home's format (`20 Oct 2026`).

## The style to copy

All values come from code that exists; use the tokens, never new hex values.

- Tokens in `app/globals.css` and `tailwind.config.ts`: `brand` (the one orange accent, light and dark), `panel`,
  `ink-soft`, `inverse`, and the type sizes `text-scene`, `text-lane`, `text-hail`.
- Titles: `font-serif font-light` (Newsreader 300). Dates, counts and small labels: `font-mono text-xs` or `text-[13px]`.
- Gutters: `GUTTER` in `components/portfolio/scenes/Scene.tsx` (20, 40 and 56 px).
- Rows: the row of `components/portfolio/scenes/WrittenScene.tsx` (180 px mono date, serif title, arrow, hairline on
  top, orange on hover).
- Thin rules separate things. No cards, boxes or badges.
- The fade-in on scroll (`.reveal`) stays on home only. Rows on other pages show at once.

Every page must work in light and dark themes and on a phone width.

## Top bar

`components/navbar.tsx` takes the look of home's bar (`components/portfolio/scenes/SceneBar.tsx`):

- round logo on the left (as SceneBar draws it);
- the six page links (projects, blog, series, lab, research, about) in small mono type on the right, orange on hover
  and for the current page;
- the theme toggle;
- the slide-out menu on phones, as today.

It stays a server component: the comment above `.site-navbar` in `app/globals.css` explains that a client navbar costs
every page its prerender. Marking the current page therefore needs a small client part or another way that keeps the
bar static (**left to the builder**). It keeps the `site-navbar` class, so home still hides it and the admin toolbar
offset (`html.is-admin .site-navbar`) still works. Home keeps its own section bar.

## Footer

`components/footer.tsx` becomes one thin line in mono type: `ttqteo v<version> · make it work, then make it right.` on
the left, GitHub and email links on the right, like the bottom line of home's contact scene. The version comes from
`package.json` as it does today. The old two-column footer and its quote go. Home keeps its contact scene.

## Page frame

Every in-scope page leaves the old 720 px column for a frame up to 1280 px wide with `GUTTER`. Each opens with a big
light serif title at home's scene size, and, where it helps, a mono count beside it (for example `5 posts`).

The shared `<main>` in `app/layout.tsx` today is `sm:container mx-auto w-[90vw]`. Whether the frame changes there or
inside each page is **left to the builder**, as long as `/admin` keeps its own layout.

## Post page

Board: `A-title-frame.dc.html`. Used by `app/blog/[...slug]/page.tsx` and `app/series/[topic]/[...slug]/page.tsx` through
`components/reader-article.tsx`, and by the loading skeleton `components/reader-article-skeleton.tsx`.

- Keep today's frame: the body column, the contents rail on the right (`TocObserver`), the reader settings
  (`components/reader-controls.tsx`), progress tracking and scroll restore.
- The back link becomes a mono text link (`← blog`, or the series name for a chapter).
- The title: light serif in home's scene style, a step smaller than the 4.75rem maximum, so long Vietnamese titles do
  not wrap into many lines. The exact size is **left to the builder**.
- Under it: the description when the post has one, in serif `ink-soft`.
- Then one mono row: the date and the read time (new; today the site shows no read time), plus the chapter number for a
  series chapter.
  - The updated date stays, in the same row (`updated <date>`), under today's rules: a blog post shows it when it
    differs from the published date by a day or more, or when MDX frontmatter declares `updated`. (**Agent's call**)
  - A series chapter shows the date it shows today (`post.updatedAt`). (**Agent's call**)
  - The chapter number uses the hub's scheme, `section.chapter` (`1.4`), the same on the hub and on the chapter page.
    The board's `chương 4` is a placeholder. (**Agent's call**)
- An MDX cover image (`cover` in frontmatter) stays where it is today, above the body. (**Agent's call**)
- Tags become plain mono links (`#ai`) to `/tags/<tag>`, not badges.
- The author line with the avatar goes. (**Agent's call**: the board does not show it, and the site has one author.)
- The contents rail: a mono `contents` label and mono links, the current heading in `brand`.
- The body (`components/post-body.tsx`, `components/post-html.tsx`) keeps its serif text. Headings inside the body
  move to serif to match the title. (**Agent's call**)

Read time: words divided by a reading speed, for both MDX and database posts. The reading speed and where it is
computed are **left to the builder**; it must not add a database column.

## Lists

Board: `Blog.dc.html`.

### Blog (`app/blog/page.tsx`, `app/blog/components/blog-index.tsx`)

- Title `Blog` and a mono count of posts.
- Today's tag filter stays at the top, as plain mono links with counts. The active one is `brand`.
- **Featured post**: when no tag filter is on, the newest post opens the list. It shows an orange mono `latest` label,
  the date and the read time in the date column, a larger light serif title, its description when it has one, and a
  `read →` link. It is the newest post, with no new database field. It does not appear again in the list below.
  (**Agent's call**: newest, not hand-picked.)
- Below it, posts are Written rows grouped by year, each year a big light serif heading.
- The 20-per-page paging stays as it works today, restyled to mono.

### Descriptions and subtitles

- Blog rows and the featured post follow the board: blog rows are date, title and arrow only.
- Where a list shows a description today, it stays as one serif `ink-soft` line under the row's title: chapter
  descriptions on the series hub, and the series description on `/series`. One row component with an optional
  description line covers both. (**Agent's call**)
- Page subtitles stay, as one serif `ink-soft` line under the page title (the blog's, each series hub's). (**Agent's
  call**)

### Tags (`app/tags/page.tsx`, `app/tags/[tag]/page.tsx`)

- `/tags/<tag>`: the same rows and year headings as the blog, without the featured post. Today's boxed series card
  becomes one row with the series description as its second line, above the posts. (**Agent's call**)
- `/tags`: each tag as a Written row, the count in the date column.

### Series (`app/series/page.tsx`, `app/series/[topic]/page.tsx`)

- `/series`: each series as a Written row with its chapter count in the date column.
- Series hub: each section is a serif heading, with its chapters as Written rows and the chapter number in the date
  column. The field notes block at the end follows the same rows.

### Lab (`app/lab/page.tsx`) and Projects

The new page title, then `IndexTable` (`components/portfolio/IndexTable.tsx`) as it is. `IndexTable` itself does not
change, because `/projects` uses it too.

## About (`app/about/page.tsx`)

The page stays. It opens with a big serif title and the intro, then the Currently block, then Education and Skills as
rows with mono labels on the left (years for Education, the group name for Skills). It ends with home's contact scene
(`components/portfolio/scenes/ContactScene.tsx`) in place of today's Contact list.

- ContactScene already ends with the version line and the GitHub and LinkedIn links, so `/about` hides the site footer
  the way home does (a marker like `.home-scenes`), and LinkedIn stays through ContactScene. (**Agent's call**)
- The scene is full width, so `/about` steps out of the page frame for it.
- ContactScene's `.reveal` classes need home's `RevealRoot`. ContactScene gets an option to render without them, off by
  default, so home does not change. (**Agent's call**)

## 404 (`app/not-found.tsx`)

A big serif `Not found`, one plain line on what happened, and mono links to home and the blog. No "Oops".

## Order of work

1. Top bar, footer and page frame. Check `/admin` and the editor right after this step.
2. Post page.
3. Blog list, tags, series.
4. About, lab, 404, and the frame of projects and research.

## Checks

- Every in-scope page in light and dark mode, at desktop and phone width, against the two boards where they apply.
- `/admin`, the post editor and focus mode look and work as before.
- Home is unchanged.
- Reader settings (font, size, contents on or off) still work on post pages.
- Unit tests for the read time and the featured-post choice (newest, hidden while a tag filter is on).
- In local dev use `next dev --webpack`: Turbopack returns 404 for post pages and API routes on this machine. Build with
  `pnpm exec next build`, never `pnpm build` (its prebuild writes to the real Supabase).

## Notes for the builder

- No em dashes in copy written for the site.
- Local `master` holds 15 commits of the MCP work that are not pushed. Do not push anything: the owner decides what
  goes live.
- Read `node_modules/next/dist/docs/` before writing Next.js code (`AGENTS.md`).

## Builder's decisions

Settled by the builder in the autonomous run, each with its reason.

### Frame and chrome

- **The page frame lives in each page, not in `app/layout.tsx`.** A new `<PageFrame>` (`components/page-frame.tsx`)
  carries the class `page-frame`, and `app/globals.css` widens the shared `<main>` with
  `body:has(.page-frame) main`, the same `:has()` rule home already uses for `.home-scenes`. Why: `<main>` keeps
  `sm:container mx-auto w-[90vw]` for every page that does not opt in, so `/admin`, the editor, `/mindmap`, `/tldraw`
  and the other out-of-scope pages do not change at all, and the layout stays one static shell.
- **Frame values.** Up to 1280 px wide, centered, `GUTTER` on both sides, top padding stepping to 72 px (the board's
  value), 96 px at the bottom. `<PageTitle>` sets the title in `font-serif text-scene font-light` (home's scene size)
  with an optional mono count at `text-[13px]` on the right and an optional serif `ink-soft` subtitle under it.
  `<BackLink>` is the mono `← label` link. All three live in `components/page-frame.tsx` so no page restyles its own.
- **`app/blog/layout.tsx` and `app/about/layout.tsx` go.** They only added padding, which the frame now owns.
- **Marking the current page keeps `components/anchor.tsx`.** It is already the small client part the bar uses
  (`usePathname`), and the bar around it stays a server component, so the shell still prerenders. Anchor gains
  `aria-current="page"` on the current link, so the state is readable by assistive tech and by the browser scenario.
- **The bar keeps its 56 px height** (`h-14`). The reader's contents rail and settings sit at `sticky top-16`, which
  assumes a bar that tall.
- **The round logo is one component.** `components/portfolio/AvatarDisc.tsx` draws the avatar in the white disc the way
  `SceneBar` does today; `SceneBar` (pointing at `#top`) and the site bar (pointing at `/`) both use it, and home's
  markup does not change.
- **Contact data has one source.** `data/contact.ts` holds the email, the GitHub and LinkedIn addresses and the
  signature line `ttqteo v<version> · make it work, then make it right.` (version from `package.json`).
  `ContactScene` and the footer both read it.
- **Hiding the site footer on `/about`** uses a marker class `own-footer` and the rule
  `body:has(.own-footer) .site-footer { display: none; }` in `app/globals.css`.
- **`ContactScene` gets `reveal?: boolean`, default `true`.** `/about` passes `reveal={false}`. Home calls it without
  the prop, so its markup stays the same.

### Shared pieces

- **One date helper.** `lib/display-date.ts` exports `displayDate(value)`, which gives home's `20 Oct 2026`: an ISO
  timestamp reads in UTC (what home does today), and a bare date (`2025-05-31`, or the legacy `31-05-2025`) is read
  from its digits without `Date`, so it shows that calendar day on any machine. Home's own `formatDate` in
  `app/page.tsx` is replaced by it, with the same output. An MDX post's bare frontmatter date becomes UTC midnight of
  its own digits in the listings (`toUnifiedMdxPost`, through the same `bareDateParts`), so lists and year headings show
  the day the post page shows wherever the site is built.
- **Newsreader loads its `vietnamese` subset** next to `latin` (`app/layout.tsx`). Without it the 64 px serif titles
  draw Vietnamese letters from the Georgia fallback, letter by letter. Latin glyphs do not change, so home looks the
  same; Vietnamese titles anywhere in serif (home's Written rows, the editor's serif text) now draw in Newsreader.
  Inter, the interface font of `/admin`, is left as it is.
- **One row.** `components/portfolio/WrittenRow.tsx` is the Written row (180 px mono date column, serif title, arrow,
  hairline on top, orange on hover) with an optional serif `ink-soft` description line. `WrittenScene` renders through
  it, and home's markup does not change.
- **Two new type sizes** in `tailwind.config.ts`, both tokens, no hex: `text-title`
  `clamp(2.25rem, 4.6vw, 4rem)` for the post title (the board's 64 px, one step under `text-scene`'s 4.75rem), and
  `text-feature` `clamp(2rem, 4.2vw, 3.25rem)` for the featured post's title (the board's 52 px, a step above the year
  headings at `text-lane`).
- **Chapter numbers come from one function.** `chapterNumber(groups, slug)` in `lib/guides.ts` gives `1.4` (section
  position, then chapter position, both counted from 1, the Other section last), used by the hub and the chapter page.

### Post page

- **Read time: 200 words a minute, rounded up, never under 1 minute.** A word is a run of letters or digits (any
  script, so Vietnamese syllables count one each) after HTML tags, markdown link and image targets and MDX
  frontmatter are dropped. Computed at render time from content the page already loads: `readMinutes(text)` in
  `lib/read-time.ts` for a database post's HTML, `getBlogReadMinutes(slug)` in `lib/markdown.ts` for an MDX file. No
  database column.
- **The code-block and diagram controls inside a post body keep their current words** (`copy`, `đã copy`, `lỗi`,
  `sơ đồ`, in `components/post-html.tsx` and `components/mermaid-diagram.tsx`). They are part of the body, which the
  editor preview renders with the same components, and the editor's interface is Vietnamese; changing them would
  change `/admin`, which the spec's checks require to stay as before.
- **Meta row order.** Blog post: date, `updated <date>` when it applies, `<n> min read`, then the tags as `#tag`
  links. Series chapter: `chapter 1.4 · <series name in lowercase>`, `updated <date>` (today's `post.updatedAt`),
  `<n> min read`, then the tags. Items are spaced apart, as on the board, with no separator characters between them.
- **Body headings are serif at weight 400 whatever font the reader picks,** so they always match the title. The rule is
  set on the reader page's wrapper (`components/reader-article.tsx`), not in `PostBody`: the editor's preview renders
  `PostBody` too, and `/admin` must not change.
- **The reader settings trigger becomes a mono `Aa`** as on the board. Its menu, its place and what it does stay.
- **Contents rail:** a mono `contents` label, links in mono `text-xs`, the current heading in `brand`.
- **The loading skeleton** follows the new shape: back link, large title bar, description bar, one meta bar, body
  lines, contents lines; no avatar circle.

### Lists

- **Blog filter row:** an `all <n>` control first (active, in `brand`, when no tag is chosen), then each tag with its
  count, then `all tags →` to `/tags`. Tags stay buttons with `aria-pressed`, as today. The group is labelled
  `Filter by tag`.
- **The featured post shows on page 1 with no tag filter,** and the 20-per-page paging runs over the posts after it.
  It is the post with the latest creation date, chosen by a pure function the unit tests cover.
- **Year headings** use the year of the date the row shows (UTC, like the date).
- **Rows drop today's "updated" dot and tag chips** (the board shows date, title and arrow only).
- **`/tags`:** the count goes in the date column (`3 posts`); a tag that is also a series carries the description
  line `series`.
- **`/tags/<tag>`:** `← all tags` back link, the title `#<tag>` with a count, then the series row (date column
  `series`, the series description as its second line), then the posts by year.
- **`/series`:** the date column holds `<n> chapters`, or `coming soon` when a series has none.
- **Series hub:** each section title in `font-serif text-lane font-light`, its chapters as rows with the number in the
  date column and the chapter description as the second line. Field notes: the same heading style, one line
  `Related posts from the blog.`, then rows with the date in the date column.

### Pages and copy

- **Page subtitles keep their current text** (blog, `/series`, `/tags`, each hub, projects, research, lab): the owner
  wrote them as page copy, and the spec keeps subtitles. Every other piece of interface text on the in-scope pages is
  English: `posts`, `all tags`, `updated`, `chapters`, `coming soon`, `No chapters yet.`, `No posts tagged <tag>.`,
  `No tagged posts yet.`, `Filter by tag`, `Related posts from the blog.`
- **The toasts the root layout shows every visitor are English too:** the reader's resume toast (`Reading`,
  `Continue from ...`, `Close`) and the new-version toast (`A new version is available`, `Reload to use it.`, `Reload`).
  The new-version toast is one component for the whole site, so `/admin` shows it in English as well. The admin-only
  writer toast keeps its Vietnamese text.
- **`/lab` keeps its title text** (`Lab & Research`); `/projects` gets a count (`<n> projects`); research keeps its
  `last updated` line under the subtitle. Their content below the title does not change.
- **About:** the intro in serif, the Currently block as a mono label and lines, Education rows (mono years on the
  left), Skills rows (mono group name on the left), then `ContactScene` at full width. The old Contact list goes;
  email, GitHub and LinkedIn all stay through the scene.
- **404 copy:** title `Not found`, the line `There is no page at this address.`, and mono links `← home` and `blog →`.

### Checks

- **The browser scenario** (`node scripts/e2e/run.mjs`) gains one step file per area, each shooting its pages at
  1280 x 800 and 390 x 844, in light and dark, full page, and failing if a phone-width page scrolls sideways. The
  fake Supabase gains rows that exist from the build on: two `system-design` chapters (`E2E chapter: caching`,
  `E2E chapter: queues`) and one field note (`E2E field note`), so the hub, a chapter page and a series tag have
  something to show; and 18 older published articles dated in 2024 (`E2E archive post 01` to `18`), so `/blog` has a
  second page. They are older than every post home shows, so home's Written rows do not pick them up. The second page
  also counts the published MDX posts in `contents/blogs` (4 today) and needs at least two of them.
- **The runner installs its own `node_modules` when the project's is a link to a folder outside it** (an engine worktree
  on another drive), because Turbopack cannot build through such a link. It removes the link only, never its target. A
  step that opens a series hub after a write sets `freshSite`, which restarts the site first.
- **Every visual state gets a step where a browser can reach it:** the empty filter (`/blog?tag=nope`), the empty hub
  (`/series/java-core`, which has no chapters in the fake), `coming soon` on `/series`, and paging. `/blog`'s own
  loading state cannot be reached in a browser: the page is static, prerendered at build and prefetched whole by every
  link, so its `loading.tsx` is covered by a unit render instead. The post page's loading state is unreachable in a
  browser for the same reason: both post routes have `generateStaticParams` and `revalidate = 300`, so Next waits for
  the whole page before it answers a first visit and the skeleton never reaches a browser. A unit render covers it
  (`tests/components/reader-article-skeleton.test.tsx`).
- **Focus mode** is checked by sending its shortcut (`keydown` `f` with Ctrl and Shift, the event
  `components/contexts/focus-mode-context.tsx` listens for) on a public page, as the admin (the admin toolbar and the
  site bar hide) and logged out (the site bar and the footer hide; the admin never sees the footer).
- **Home unchanged** is checked twice: unit tests that compare the rendered markup of the refactored home pieces with
  the markup from before the change, and home screenshots in the scenario.

### Out of scope, unchanged

- `app/error.tsx` and `/lab/[slug]` are not in the spec's list and stay as they are.
- `app/blog/components/blog-card.tsx` is dead code today and is left alone.
