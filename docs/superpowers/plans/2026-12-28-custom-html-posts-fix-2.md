# Fix round 2: an image still uploading is not lost

**Goal:** An image the owner gave to either editor never disappears without a word, and the focused code box shows a whole
outline.

**Architecture:** The shared save hook learns that an upload is running. It refuses the two saves that replace the page, and
its leave guards count the upload as unsaved work. The outline is a style fix in the code box.

**Spec:** `docs/superpowers/specs/2026-12-27-custom-html-posts-build-design.md`

## What is wrong

Measured on the built site, in both editors: on a new post, paste an image, press Ctrl+S while it uploads, then let the
upload finish. The first save moves the page to `/admin/edit/<id>`, which mounts a new editor. The file reaches the storage,
but no tag goes in, no message shows, and the saved row holds only the text. By reading the code, "save and leave" loses the
image the same way, and leaving with no other change does not ask.

Saves of a post that already has an id are fine: the page stays, and the tag goes in after the save.

The rules of the first plan still hold: never `pnpm build`, never push or deploy, no em dash in text or comments, text in
`/admin` in Vietnamese, no attribution trailer in a commit message.

### Task 1: Saving and leaving know about an upload
**Depends on:** none
**Model:** sonnet
**Files:** `components/use-image-upload.ts`, `tests/components/use-image-upload.test.tsx`, `app/admin/edit/[id]/use-post-saving.ts`, `tests/post-saving.test.tsx`, `app/admin/edit/[id]/edit-html-client.tsx`, `app/admin/edit/[id]/edit-post-client.tsx`, `components/simple-editor.tsx`, `scripts/e2e/steps/20-admin-save.mjs`, `scripts/e2e/steps/52-html-editor.mjs`

- `useImageUpload`: `isUploading` stays true until the last running upload ends. Today the first of several to finish turns
  it off.
- `usePostSaving` takes `uploading?: boolean`, left out means false.
  - `save` sends nothing and shows the toast `Ảnh đang tải lên. Đợi tải xong rồi lưu.` when an upload is running and the save
    would replace the page: the post has no id yet (`saver.postId` is null), or `leaveTo` is set. The leave dialog then stays
    open, as it does for a `refuse`.
  - Both leave guards (`beforeunload` and the click on a link) are on while the text is unsaved or an upload is running.
  - Autosave, and every button save of a post with an id that stays on the page, are unchanged.
- `EditHtmlClient` passes its own `isUploading`.
- `SimpleEditor` gets `onUploadingChange?: (uploading: boolean) => void`, and `EditPostClient` keeps the value and passes it
  on. Do not move `useImageUpload` into `EditPostClient`: that would pull the image compressor into the first chunk of the
  route.
- No queue, no saving by itself once the upload ends. The owner presses the button again.

Tests, each seen failing first:

- `use-image-upload.test.tsx`: two uploads run, one ends, `isUploading` is still true; the second ends, by success or by
  failure, and it is false.
- `post-saving.test.tsx`: with an upload running, a new post sends nothing and shows the toast, and the same press works once
  the upload has ended; a post with an id is saved; "save and leave" sends nothing, does not navigate and keeps the dialog
  open; with unchanged text, a click on a link opens the dialog and `beforeunload` is prevented, and neither happens once
  the upload has ended.

Scenario steps. Both hold the upload with `page.route`, the way `html-editor-images` does:

- `html-editor-new-image` in `52-html-editor.mjs`: a new HTML post, text, an image pasted. Save Draft during the upload shows
  the toast and creates no row (screenshot). The back arrow asks before leaving (screenshot), and "Lưu nháp rồi thoát" keeps
  the dialog and the page. Stay, let the upload end, and Save Draft: the row holds the text and the `<img>` tag, and so does
  the box after the address has changed (screenshot).
- `editor-new-post-image` in `20-admin-save.mjs`: the same first save in today's editor. No row during the upload, and the
  row holds the image after it (screenshots of both).

**Acceptance**

- The tests and steps above pass. The report quotes them failing before the change.
- No existing test or step is edited or removed: `tests/admin-editor-save.test.tsx` and `tests/admin-html-editor.test.tsx`
  pass untouched, and the diffs of the two step files only add lines.
- `node scripts/e2e/run.mjs --only 20`, then `--only 21 --skip-build` and `--only 52 --skip-build`, all pass. Run them one
  after another: they share the port of the build.

### Task 2: The focused code box shows a whole outline
**Depends on:** none
**Model:** sonnet
**Files:** `components/html-code-box.tsx`, `scripts/e2e/run.mjs`

- The outline of the focused box has no left edge, and its top and bottom lines start only after the line numbers: the
  gutter of CodeMirror is opaque and sits above the outline. All four sides must show, in light and dark, also with the code
  scrolled sideways and with the find panel open. A style change only: no new element in the page's tree unless a style
  cannot do it, and nothing that moves the text by a pixel.
- In `scripts/e2e/run.mjs` put back two spaces that the last round removed by accident: `p.on("console", (msg) => {` and the
  alignment of the `baseUrl` line in the comment above `makeContext`.

**Acceptance**

- The screenshots of the step `html-editor-keyboard` (`node scripts/e2e/run.mjs --only 52`) show the outline on all four
  sides of the box, line numbers included. Look at them, and also at one in the dark theme and one with a long line scrolled
  to the right, taken by a throwaway step that is not committed.
- `tests/components/html-code-box.test.tsx` passes untouched.
- `git diff f8be7b8 -- scripts/e2e/run.mjs` shows only the two whitespace changes.
