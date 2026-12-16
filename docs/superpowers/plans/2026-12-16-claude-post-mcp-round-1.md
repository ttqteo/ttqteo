# Write posts from Claude Code with MCP: fix round 1

**Goal:** The post routes never answer success for a write that did not happen, and text typed while a save is in flight
stays protected in the editor.

**Spec:** `docs/superpowers/specs/2026-12-16-claude-post-mcp-build-design.md`
**Setup:** `CI=1 pnpm install --frozen-lockfile --prefer-offline`
**Check:** `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/eslint/bin/eslint.js app lib components scripts tests`
**Verify:** `{ [ -n "$ARC_VERIFY_CHANGED" ] && ! grep -qx pnpm-lock.yaml "$ARC_VERIFY_CHANGED" || CI=1 pnpm install --frozen-lockfile --prefer-offline; } && CI=1 node node_modules/vitest/vitest.mjs run --reporter=dot --pool=threads --maxWorkers=4`
**Final:** `node scripts/e2e/run.mjs`

Both defects were reported by the run's own tasks (Task 3 and Task 6 under Found not fixed). The spec's rule they break:
"Write failures are never reported as success."

## Rules for every task

- Read the page for what you use in `node_modules/next/dist/docs/` before writing Next.js code.
- Never run `pnpm build`: its prebuild step writes to the real Supabase. Use `node node_modules/next/dist/bin/next build`.
  Never push, deploy, or write to the real Supabase project.
- Run focused tests with `CI=1 node node_modules/vitest/vitest.mjs run <files>`. `pnpm exec` hangs in Git Bash here.
- Do not touch `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `tailwind.config.ts` or `.gitignore`: the owner has
  uncommitted edits to them.
- Never commit `AGENTS.md` or `CLAUDE.md`. No new secret, and nothing new in `.env`. Never log a token.
- UI text is Vietnamese, as in the rest of `/admin`. No em dashes in any text or comment you write. Commit messages carry no
  attribution trailer.
- A test that calls a route handler starts with `// @vitest-environment node`.
- Before you finish, run the scenario steps that use what you changed (`node scripts/e2e/run.mjs --only 20`), since the
  scenario's fake Supabase answers these requests too. If a step fails because the fake answers differently from Supabase, fix
  the fake (`scripts/e2e/fake-supabase.mjs`) and say so in the report.

### Task 1: The post routes never report a failed write as success
**Depends on:** none
**Model:** sonnet
**Files:** `app/api/posts/route.ts`, `app/api/posts/[id]/route.ts`, `lib/post-store.ts`, `lib/post-store.test.ts`, `tests/api-post-update.test.ts`

Today `DELETE /api/posts/[id]` answers `{ success: true }` and refreshes the public pages when the table policy hid the row
and nothing changed, and when no post has that id. `POST /api/posts` retries the insert with fewer columns when the database
names a column, so it can answer 200 after dropping fields, and a taken slug is a 500 with the database's message. It also runs
the write through `safeFetch`, whose 8 second timer the spec does not allow on a write: a write that times out may still land.

- `DELETE`, the soft one (`deleted_at`) and the permanent one (`?permanent=true`), answers success only when a row changed. When
  none did it answers as `PUT` does for the same cause: 404 when no post with that id is visible, 403 when the post is there and
  the write was refused, 500 with the message for a database error. It refreshes the public pages only after a row changed. The
  soft delete can use `updatePost` from `lib/post-store.ts`; the permanent one goes in `lib/post-store.ts` beside it, with the
  same way of telling `not_found` from `refused`.
- `POST` makes one insert with the columns the body sends, through `lib/post-store.ts`, with no retry with fewer columns and no
  timer. It answers as `PUT` does: 400 with `code: "slug_taken"` and the same Vietnamese message for a taken slug, 403 for a
  refusal, 500 for a database error. A new post that the editor publishes at once is still possible here. `create_draft` must
  still be unable to publish: whatever you add to the store for this, the MCP tool does not pass it, and its tests stay as they
  are.
- One mapping of database errors: reuse the one in `lib/post-store.ts`, do not write a second.
- The bodies the editor and the post list read stay the same on success: `POST` returns the row, `DELETE` returns
  `{ success: true }`. On failure the body has `error`, as today, so the editor's and the list's toasts show it.

Acceptance:

- In `tests/api-post-update.test.ts`: a `DELETE` of an id with no post is 404, of a post the table policy hides is 403, both
  soft and permanent, and none of them refreshes the pages; a `DELETE` that changes a row is 200 and refreshes, as today.
- In the same file: a `POST` whose insert fails on a column is 500, makes exactly one insert, and refreshes nothing; a taken
  slug is 400 `slug_taken`; an insert the table policy hides is 403; a good `POST` returns the row with `author_id` set to the
  caller.
- In `lib/post-store.test.ts`: the permanent delete gives `ok`, `not_found` and `refused` for the three cases.
- `lib/mcp/post-tools.test.ts` passes unchanged.
- `node scripts/e2e/run.mjs --only 20` passes.

### Task 2: Text typed while a save is in flight stays protected
**Depends on:** none
**Model:** sonnet
**Files:** `app/admin/edit/[id]/edit-post-client.tsx`, `tests/admin-editor-save.test.tsx`

In `edit-post-client.tsx`, a good save sets `setDirtyVsServer(false)` and clears the local draft, in `handleSave` (the
buttons) and in the autosave timer. When the author typed while that request was in flight, the newer text is on neither the
server nor in the local draft, and `beforeunload` and the leave dialog no longer guard it until the next keystroke. An autosave
timer that fires while a button save runs returns at `if (loadingActionRef.current) return;` without writing the local draft,
and nothing runs it again. Closing the tab in that state loses the text with no prompt.

- After a good save the baseline is the text that was sent, as today. The leave guards then follow whether the editor's
  current text differs from that baseline, not a fixed `false`.
- When it differs, the local draft keeps the current text (it is not cleared), and the text gets its turn: the autosave sends
  it for a post that autosaves to the server, and writes it to the local draft for one that does not (published, held, new).
- An autosave that could not run because a button save was running is not lost: it runs once that save ends.
- When the author did not type during the save, everything behaves as today: guards off, local draft cleared.
- Keep the save path through `lib/post-saver.ts`: do not send `expected_updated_at` by hand.

Acceptance, in `tests/admin-editor-save.test.tsx` with a fetch that holds its answer until the test releases it:

- A button save of a draft post with typing before the answer: after the answer, a `beforeunload` event is still cancelled,
  the local draft holds the newer text, and the next autosave sends the newer text with the version from that answer.
- The same with an autosave in flight in place of a button save.
- A published post with typing during a button save: the guards stay on and the local draft holds the newer text; nothing is
  sent to the server by autosave.
- No typing during the save: after the answer, `beforeunload` is not cancelled and the local draft is cleared, as today.
- `node scripts/e2e/run.mjs --only 20` passes.
