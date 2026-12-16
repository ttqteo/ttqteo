# Bring the new home style to every page: fix round 2

**Goal:** MDX post dates show their own calendar day in every list on any machine, and the toasts every visitor can
see on the in-scope pages speak English.

**Spec:** `docs/superpowers/specs/2026-12-16-site-revamp-build-design.md`
**Verify:** `if [ -n "$ARC_VERIFY_CHANGED" ]; then CI=1 node node_modules/vitest/vitest.mjs related --run --passWithNoTests --reporter=dot --pool=threads $(tr -d '\r' < "$ARC_VERIFY_CHANGED" | grep -E '\.(ts|tsx|mjs)$' | while read -r f; do [ -f "$f" ] && printf '%s ' "$f"; done); else CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4; fi`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Final:** `node scripts/e2e/run.mjs`

Round 1 made the scenario build and pass (48 steps). The final stage's review of the shots against the spec and the
boards then found two defects:

1. On a machine east of UTC (this one is UTC+7), `/blog`, `/tags/<tag>` and home show each MDX post one day early
   (`30 May 2025` for a post dated `2025-05-31`), while the post page, `/admin` and the board show the right day.
   `toUnifiedMdxPost` in `lib/post-mapping.ts` turns the bare frontmatter date into local midnight
   (`stringToDate(...).toISOString()`), and the new rows read that timestamp in UTC, as `displayDate` does for every
   timestamp. On Vercel (UTC) the dates are right. A post dated 1 Jan would also sit under the wrong year.
2. The root layout shows every visitor three pieces of Vietnamese interface text: the reader's resume toast
   (`Đang đọc`, `Đọc tiếp từ ...`), its close label `Đóng`, and the new-version toast (`Có bản mới của trang`,
   `Tải lại để dùng bản mới nhất.`, `Tải lại`). The spec makes every interface label on the in-scope pages English.

## Rules for every task

- Read the spec's "One date helper" and "Pages and copy" parts, and this task in full, before you start.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. The runner builds with `next build` against
  a fake. Never push, deploy, or touch the real Supabase project.
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
  The first `node scripts/e2e/run.mjs` in a fresh worktree replaces its linked `node_modules` with a local install.
- Do not change anything under `app/admin`, and do not change how home looks apart from the date fix below.
- No em dash in any text or code comment you write. Commit messages carry no attribution trailer.

### Task 1: MDX dates keep their calendar day on any machine
**Depends on:** none
**Model:** sonnet
**Files:** `lib/display-date.ts`, `lib/display-date.test.ts`, `lib/post-mapping.ts`, `lib/post-mapping.test.ts`, `scripts/e2e/steps/43-blog-tags.mjs`

- `lib/display-date.ts` exports `bareDateParts(value)`: `{ year, month, day }` for a bare `YYYY-MM-DD` or legacy
  `DD-MM-YYYY` (the two patterns and the range check it already has), otherwise `null`. `displayDate` uses it, with
  the same output as today for every input; its tests stay as they are, plus a few for `bareDateParts`.
- `toUnifiedMdxPost` builds `createdAt` and `updatedAt` from a bare date as UTC midnight of those digits
  (`new Date(Date.UTC(year, month - 1, day)).toISOString()`, so `2025-05-31` gives `2025-05-31T00:00:00.000Z`). A value
  with a time keeps today's path. Leave `stringToDate` in `lib/utils.ts` as it is: other callers rely on it.
- `lib/post-mapping.test.ts` expects literal ISO strings, not `stringToDate(...)`: `date` `2026-01-04` and the legacy
  `04-01-2026` both give `2026-01-04T00:00:00.000Z`, `updated` `2026-02-13` gives `2026-02-13T00:00:00.000Z`, and a
  `2025-01-01` post's `createdAt` starts with `2025-01-01`. On this machine (UTC+7) these fail on the old code.
- Step `blog-list` in `43-blog-tags.mjs` also asserts that the row of `Áp lực thời đại AI` reads `31 May 2025`.
- Run the whole scenario once at the end (`node scripts/e2e/run.mjs`): home's Written rows and the other lists now
  show the right day, so any step that pinned the old, wrong day must be corrected. Name each one in your report.

Acceptance: the unit tests above pass; `node scripts/e2e/run.mjs` exits 0, and the `blog-list` shots show
`31 May 2025`, `24 Dec 2025`, `11 Jan 2026` and `28 Feb 2025` for the four MDX posts.

### Task 2: The toasts every visitor can see speak English
**Depends on:** none
**Model:** sonnet
**Files:** `components/resume/resume-reader-dialog.tsx`, `components/resume/resume-toast.tsx`, `components/update-prompt.tsx`, `tests/components/resume-reader-toast.test.tsx`, `tests/components/update-prompt.test.tsx`

- `ResumeReaderToast`: label `Reading`; the call to action `Continue from “<heading>”` when the entry has a heading,
  otherwise `Continue from <n>%`.
- `ResumeToast`: the close button's label `Close`. The admin-only writer toast (`resume-writer-dialog.tsx`) keeps its
  own label and call to action; only the close label it shares changes.
- `UpdatePrompt`: title `A new version is available`, description `Reload to use it.`, action `Reload`. This toast is
  one component for the whole site, so the admin sees the English text too; that is accepted.
- `tests/components/resume-reader-toast.test.tsx` renders the reader toast with and without a heading and checks the
  label, both calls to action, the `Close` button by role, and that no Vietnamese letter remains in its text.
- `tests/components/update-prompt.test.tsx` mocks `@/lib/build-version` and `sonner`, makes the version check report
  a newer build, and checks the toast's title, description and action label.

Acceptance: both test files pass, and the three components hold no Vietnamese text.
