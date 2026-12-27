# Fix round 1: scenario steps must not meet React's hidden copy

**Goal:** `node scripts/e2e/run.mjs` passes on every run, not only when a page happens to settle fast enough.

**Architecture:** One change in the scenario runner: a page load counts as done once React has removed the hidden copy of the
streamed content. No step file needs a new locator, and no app code changes.

**Spec:** `docs/superpowers/specs/2026-12-27-custom-html-posts-build-design.md`

## What failed and why

The final stage failed on one step of 72. `html-list-mark` found two `HTML` marks in the trash view:

```
strict mode violation: locator('div.grid').filter({ has: getByText('E2E list trashed-html', { exact: true }) })
  .locator('[data-html-mark]') resolved to 2 elements
```

The app is right: the page shows one mark. The second match is React's own. Streamed content arrives in a
`<div hidden id="S:n">` at the end of the body, and React moves it into place up to about 300 ms later. When the page
hydrates before that, React draws the content itself, and for a moment the visible copy and the hidden one both exist.

Measured on the built site at 97a3449:

- 40 loads of `/admin?view=trash`: 2 had both copies, for up to 234 ms. The step's locator failed on those 2 loads only.
- The whole suite with the hidden copy held for 1.5 s on every load: 12 steps failed the same way. They are
  `editor-leave-conflict`, `editor-new-post`, `editor-new-post-slug-taken`, `editor-leave`, `post-page-blog`,
  `post-page-chapter`, `post-page-reader-settings`, `post-page-mdx`, `blog-list`, `blog-paging`, `series-index` and
  `html-list-mark`. Any of them can fail a run at random, and most are older than this feature.

So the fix belongs in the runner, where one change covers these 12 and every later step.

Tried on a throwaway copy of the runner: with the change of Task 1 and the hidden copy still held for 1.5 s on every load, all
72 steps passed.

### Task 1: A page load is done when React's hidden copy is gone
**Depends on:** none
**Model:** sonnet
**Files:** `scripts/e2e/run.mjs`, `scripts/e2e/steps/00-smoke.mjs`

In `scripts/e2e/run.mjs`, `goto` and `reload` of every page of a step's context return only when the document holds no
element that matches `[hidden][id^="S:"]`.

- Put it where the runner already handles each new page (`context.on("page", ...)` in `runStep`), so tabs that a step opens
  itself get it too. Both calls keep their arguments and still return the response.
- After the `load` event no new hidden copy can arrive, so waiting for none to be left is enough. Use
  `page.waitForFunction`: a `waitFor({ state: "detached" })` on a locator is itself strict and fails on two copies.
- Leave the wait on the context's default timeout. A copy that never goes away then fails the step with an error, and is
  not skipped over.
- A comment says why the wait is there, and the text above `makeContext` that lists what a step gets mentions it.
- Change no assertion, locator or timeout in any step. If a step fails because of the wait, stop and report it.

Add the step `smoke-load-settles` to `scripts/e2e/steps/00-smoke.mjs`. It makes the rare case happen every time:

- With `context.addInitScript`, on `DOMContentLoaded` (so before the `load` event that `goto` waits for), add a
  `<div hidden id="S:held">` that repeats the baseline post's title, and remove it after 1 second.
- Open the baseline post with `page.goto`. Right after it returns, the document has no `[hidden][id^="S:"]`, and the step
  also checks that the held copy was really added, so it cannot pass by never making one.
- Do the same for `page.reload` and for a page opened with `context.newPage()`.
- Take a screenshot of the settled page.

Write the step first and see it fail on the runner as it is now, then make the change.

**Acceptance**

- `smoke-load-settles` fails before the change to `run.mjs` and passes after it. The report quotes both outcomes.
- `node scripts/e2e/run.mjs --only 00` passes, then `--only 51 --skip-build` passes 10 times in a row (`html-list-mark` is
  the step that failed the final stage).
- `node scripts/e2e/run.mjs --only 20 --skip-build`, `--only 21`, `--only 42` and `--only 43` pass, all with `--skip-build`.
  These files hold most of the 12 steps above. Run them one after another: they share the port of the build.
- The task's `Check` passes. `git diff` shows only the two files.
- Rules from the first plan still hold: never `pnpm build`, never push or deploy, no em dash in text or comments, no
  attribution trailer in the commit message.
