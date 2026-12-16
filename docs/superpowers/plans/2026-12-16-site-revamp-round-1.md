# Bring the new home style to every page: fix round 1

**Goal:** `node scripts/e2e/run.mjs` builds and passes in an engine worktree, whose `node_modules` is a link to the
main checkout on another drive, and every scenario step the run added passes on the merged result.

**Spec:** `docs/superpowers/specs/2026-12-16-site-revamp-build-design.md`
**Verify:** `if [ -n "$ARC_VERIFY_CHANGED" ]; then CI=1 node node_modules/vitest/vitest.mjs related --run --passWithNoTests --reporter=dot --pool=threads $(tr -d '\r' < "$ARC_VERIFY_CHANGED" | grep -E '\.(ts|tsx|mjs)$' | while read -r f; do [ -f "$f" ] && printf '%s ' "$f"; done); else CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4; fi`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Final:** `node scripts/e2e/run.mjs`

The final stage failed before any step ran. `next build` stopped with the Turbopack panic "Symlink [project]/node_modules
is invalid, it points out of the filesystem root". The run's plan has no Setup line, so the engine gave each worktree a
`node_modules` that is a junction to `D:\ttqspace\ttqteo\node_modules`, while the worktrees live on `C:`. Turbopack
cannot follow a link that leaves the project, and no `turbopack.root` can hold both drives. The earlier MCP run passed
because its Setup ran `CI=1 pnpm install --frozen-lockfile --prefer-offline`, which gives a worktree a node_modules of
its own (pnpm's links then point inside the project). A round cannot change the Setup line, so the runner does it.

Because of the same failure, no worker could run the scenario: every step in `40-home.mjs` to `45-pages.mjs`, and the
changed `expectNoPage` in `30-mcp.mjs`, has never run. Their first run is in this task.

## Rules for every task

- Read the spec, including its "Builder's decisions" section, and the round's task in full before you start.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. The runner builds with `next build` against
  a fake. Never push, deploy, or touch the real Supabase project.
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
- Never delete, move or rewrite a real directory or file outside this worktree. Removing the `node_modules` link
  removes the link only: use `fs.unlinkSync` on it (on Windows it removes a junction without touching its target),
  never `fs.rmSync(..., { recursive: true })`.
- Never commit `AGENTS.md` or `CLAUDE.md` if `next` writes them. No em dash in any text or code comment you write.
  Commit messages carry no attribution trailer.

### Task 1: The scenario builds in an engine worktree, and every new step passes
**Depends on:** none
**Model:** sonnet
**Files:** `scripts/e2e/run.mjs`, `scripts/e2e/modules-link.mjs`, `tests/e2e-modules-link.test.ts`, `scripts/e2e/looks.mjs`, `scripts/e2e/fake-supabase.mjs`, `tests/e2e-fake-supabase.test.ts`, `scripts/e2e/steps/30-mcp.mjs`, `scripts/e2e/steps/40-home.mjs`, `scripts/e2e/steps/41-chrome.mjs`, `scripts/e2e/steps/42-post.mjs`, `scripts/e2e/steps/43-blog-tags.mjs`, `scripts/e2e/steps/44-series.mjs`, `scripts/e2e/steps/45-pages.mjs`

Part 1, the runner:

- New `scripts/e2e/modules-link.mjs` exports `outsideModulesLink(root)`. It returns the resolved target when
  `<root>/node_modules` is a symbolic link or junction (`fs.lstatSync(...).isSymbolicLink()`, which is true for a
  junction on Windows) whose real path is not inside `root`. It returns `null` for a real directory, for a link that
  stays inside `root`, and when `node_modules` is missing. Compare paths case-insensitively on Windows.
- `run.mjs`, before `build()` (not with `--skip-build`): when `outsideModulesLink(root)` gives a target, say
  `e2e: node_modules links to <target>, outside the project, which Turbopack cannot build from; installing a local copy`,
  remove the link with `fs.unlinkSync`, and run `pnpm install --frozen-lockfile --prefer-offline` in `root` with `CI=1`.
  Spawn it through the shell on Windows (pnpm is a `.cmd` shim there), log to `install.log` in the output directory,
  and on a non-zero exit or a 15-minute timeout throw a `RunnerError` that names the log, prints its tail, and says to
  run `CI=1 pnpm install --frozen-lockfile --prefer-offline` in the project before trying again. In the main checkout,
  where `node_modules` is a real directory, nothing changes.
- `tests/e2e-modules-link.test.ts` (`// @vitest-environment node`) builds a temporary root and checks each case:
  a real directory gives `null`, a missing one gives `null`, a link into the root gives `null`, and a link to a
  directory outside the root gives that directory. Create links with `fs.symlinkSync(target, path, "junction")`, which
  needs no admin rights on Windows.

Part 2, the first run of the scenario:

- Run `node scripts/e2e/run.mjs` in your worktree. Its `node_modules` is the same kind of link, so the run first proves
  Part 1, then runs every step. Then rerun with `--skip-build` or `--only <prefix>` while you fix.
- Fix every failing step. When a page does not do what the spec says, fix the page or component, which may be any file
  this run changed (`git diff --stat f7aa73d..HEAD`). When a step expects something the spec does not ask for, or reads
  the markup wrongly, fix the step. Never delete a step, never loosen an assertion only to make it pass, and name each
  assertion you changed, with why, in your report.
- Notes the earlier tasks left: `blog-paging` relies on 4 published MDX posts in `contents/blogs` (24 articles on
  `/blog`, 23 after the featured post, so page 2 holds `E2E archive post 03` to `01`); `blog-list` assumes the featured
  post is `E2E baseline post`, so a step before `43` that leaves a newer published post in the cached `/blog` would
  break it; an IndexTable row on `/projects`, `/research` and `/lab` is found by its link role and a name pattern,
  not by exact text.
- If a step fails because the fake answers differently from Supabase, fix `scripts/e2e/fake-supabase.mjs` with a unit
  test in `tests/e2e-fake-supabase.test.ts`, and say so in your report.

Acceptance:

- `tests/e2e-modules-link.test.ts` passes.
- In a worktree whose `node_modules` is a junction to another drive, `node scripts/e2e/run.mjs` installs, builds and
  passes every step with exit 0. Your report gives the step count and the output directory with the screenshots.
- In the main checkout layout (a real `node_modules`), the runner neither removes nor installs anything.
