# Write posts from Claude Code with MCP: fix round 2

**Goal:** The editor's new-post save and the permanent delete from the post list run in the browser scenario, a refused
delete shows as an error there, and `POST /api/posts` answers 400 to a body that is not JSON.

**Spec:** `docs/superpowers/specs/2026-12-16-claude-post-mcp-build-design.md`
**Setup:** `CI=1 pnpm install --frozen-lockfile --prefer-offline`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Verify:** `{ [ -n "$ARC_VERIFY_CHANGED" ] && ! grep -qx pnpm-lock.yaml "$ARC_VERIFY_CHANGED" || CI=1 pnpm install --frozen-lockfile --prefer-offline; } && CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4`
**Final:** `node scripts/e2e/run.mjs`

Round 1 changed `POST /api/posts` (one insert, no retry, `slug_taken`) and `DELETE /api/posts/[id]` (success only when a row
changed). Route tests cover both, but no browser step drives the editor's new-post save or the permanent delete (Task 10 of
round 1, Not verified). `POST` also still throws when the body is not JSON (round 1, Found not fixed).

## Rules for every task

- Read the page for what you use in `node_modules/next/dist/docs/` before writing Next.js code.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. Use `node node_modules/next/dist/bin/next build`.
  Never push, deploy, or write to the real Supabase project.
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
- Do not touch `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `tailwind.config.ts` or `.gitignore`: the owner has
  uncommitted edits to them.
- Never commit `AGENTS.md` or `CLAUDE.md`. No new secret, and nothing new in `.env`. Never log a token.
- No em dashes in any text or comment you write. Commit messages carry no attribution trailer.
- A test that calls a route handler starts with `// @vitest-environment node`.

### Task 1: New posts and permanent deletes in the browser scenario
**Depends on:** none
**Model:** sonnet
**Files:** `scripts/e2e/steps/20-admin-save.mjs`, `app/api/posts/route.ts`, `tests/api-post-update.test.ts`

Scenario notes from the earlier tasks: use `ctx.baseUrl` (localhost), role locators on `/admin` and the editor, and wait for
the condition in the fake (`until(...)`) as the existing steps of `20-admin-save.mjs` do. Every step takes a screenshot of the
state it names. `ctx.login.asAdmin({ appMetadata: {} })` gives the admin a token without the admin claim: the site lets the
admin in by email, and the fake's table policy, which reads the claim from the token, then hides every write. If a step fails
because the fake answers differently from Supabase, fix `scripts/e2e/fake-supabase.mjs` with a unit test in
`tests/e2e-fake-supabase.test.ts`, and say so in the report.

- `POST /api/posts` answers 400 with an `error` when the body is not valid JSON or not an object, as `PUT` does, and inserts
  nothing.
- New steps in `20-admin-save.mjs`:
  - `editor-new-post`: from `/admin/edit/new`, fill in a title, a slug and some text and press Save Draft. Exactly one
    `POST /api/posts` goes out; the fake has one new row, a draft, with the admin as `author_id`; the address becomes
    `/admin/edit/<id>`. A second Save Draft after a small change is a `PUT` to that id, and the fake still has one row for
    the slug.
  - `editor-new-post-slug-taken`: a new post with the slug of a seeded post. Save Draft shows the slug message the route
    sends (Vietnamese, the one `PUT` uses), the fake has no new row, and the address stays `/admin/edit/new`.
  - `list-purge`: a seeded post in the trash, deleted for good from `/admin?view=trash` with the list's own controls. The
    row is gone from the fake.
  - `list-delete-refused`: logged in as the admin with no admin claim in the token, moving a post to the trash and deleting
    one for good from the list both show an error, and both rows are unchanged in the fake.

Acceptance:

- In `tests/api-post-update.test.ts`: a `POST` with a body that is not JSON, and one that is not an object, is 400 and makes
  no insert.
- `node scripts/e2e/run.mjs --only 20` passes with the four new steps and the existing ones, each new step with its
  screenshots.
- No existing step of `20-admin-save.mjs` is changed, apart from a shared helper it may move into.
