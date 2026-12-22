# Bring the new home style to every page

Status: draft, under builder check
Date: 2026-12-16
Canvas: `.superpowers/design/site-revamp/project/` (boards `A-title-frame.dc.html`, `Blog.dc.html`)

Items marked **Agent's call** were decided by the agent. The owner confirmed every part of this design.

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
