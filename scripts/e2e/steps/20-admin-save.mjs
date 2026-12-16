// The editor in /admin, typing in the real editor: an old tab must not overwrite
// what changed behind it. The browser's own requests are counted from the page
// (what the tab sent), and the fake's rows say what the server holds.
//
// Texts that a step types are ASCII and unique to the step, so a row's HTML
// can be searched for them whatever markup the editor wraps them in.
import assert from "node:assert/strict";

/** The editor waits this long after the last change before it saves. */
const AUTOSAVE_MS = 5000;
/** How long a step waits to see that nothing is sent: longer than the delay. */
const QUIET_MS = AUTOSAVE_MS + 2500;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check, what, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

function seedPost(fake, name, overrides = {}) {
  return fake.seedBlog({
    slug: `2026/12/16/e2e-${name}`,
    title: `E2E ${name}`,
    content: "<p>Original text.</p>",
    is_published: false,
    ...overrides,
  });
}

/** The writes the page sends to /api/posts, as the browser made them. */
function trackSaves(page) {
  const sent = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/posts") || request.method() === "GET") return;
    let body = {};
    try {
      body = JSON.parse(request.postData() ?? "{}");
    } catch {
      // not JSON: leave the body empty
    }
    sent.push({ method: request.method(), path: pathname, body });
  });
  return sent;
}

async function openEditor(ctx, row) {
  await ctx.login.asAdmin();
  await ctx.page.goto(`${ctx.baseUrl}/admin/edit/${row.id}`);
  await ctx.page.locator(".ProseMirror").waitFor();
  return trackSaves(ctx.page);
}

async function typeInEditor(page, text) {
  const editor = page.locator(".ProseMirror");
  // Near the top left, in the first paragraph: the middle of the box is far
  // below the text. Then to the end, so the text is appended.
  await editor.click({ position: { x: 40, y: 20 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const noticeOf = (page) =>
  page.getByRole("alert").filter({ has: page.getByRole("button", { name: "Tải lại trang" }) });
const localDraft = (page, id) =>
  page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  }, `ttqteo:editor-draft:${id}`);

/** The row's own text fields, to see that a write left them as they were. */
const fieldsOf = (row) => ({
  title: row.title,
  slug: row.slug,
  description: row.description,
  content: row.content,
  tags: row.tags,
  type: row.type,
});

export const steps = [
  {
    name: "editor-own-saves",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "own-saves");
      const sent = await openEditor(ctx, row);

      // An autosave reaches the server, carries the version, and no is_published.
      await typeInEditor(page, " Autosave one.");
      await until(() => fake.blog(row.id).content.includes("Autosave one."), "the first autosave");
      assert.equal(sent.length, 1);
      assert.equal(sent[0].method, "PUT");
      assert.equal(sent[0].body.expected_updated_at, row.updated_at, "autosave must send the version it loaded");
      assert.ok(!("is_published" in sent[0].body), "autosave must not send is_published");
      const afterFirst = fake.blog(row.id).updated_at;
      assert.notEqual(afterFirst, row.updated_at);
      await ctx.shot("first-autosave-reached-the-server");

      // The save button sends the version the autosave got back.
      await typeInEditor(page, " Button two.");
      await button(page, "Save Draft").click();
      await until(() => fake.blog(row.id).content.includes("Button two."), "the save button");
      assert.equal(sent.length, 2);
      assert.equal(sent[1].body.expected_updated_at, afterFirst);
      assert.equal(sent[1].body.is_published, false);
      const afterButton = fake.blog(row.id).updated_at;
      await ctx.shot("save-button-reached-the-server");

      // Saving a draft lands in preview; back to writing, then another autosave.
      await button(page, "Viết").click();
      await typeInEditor(page, " Autosave three.");
      await until(() => fake.blog(row.id).content.includes("Autosave three."), "the autosave after the button");
      assert.equal(sent.length, 3);
      assert.equal(sent[2].body.expected_updated_at, afterButton);
      assert.ok(!("is_published" in sent[2].body));
      assert.equal(fake.blog(row.id).is_published, false);
      assert.equal(await noticeOf(page).count(), 0, "no conflict notice on a tab that is the only writer");
      await ctx.shot("autosave-after-the-button-reached-the-server");
    },
  },

  {
    name: "editor-changed-elsewhere",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "changed-elsewhere");
      const sent = await openEditor(ctx, row);

      // Claude writes and publishes behind the open tab.
      const elsewhere = fake.updateBlog(row.id, {
        content: "<p>Claude wrote this.</p>",
        is_published: true,
      });

      await typeInEditor(page, " Typed in the old tab.");
      await noticeOf(page).waitFor();
      await ctx.shot("changed-elsewhere-notice");

      // The old tab wrote nothing: the row keeps the other text, its version
      // and its published state.
      assert.equal(sent.length, 1, "only the autosave that got the 409 was sent");
      const after = fake.blog(row.id);
      assert.equal(after.content, "<p>Claude wrote this.</p>");
      assert.equal(after.is_published, true);
      assert.equal(after.updated_at, elsewhere.updated_at);

      // More typing goes to the local draft at once, and nothing goes out.
      await typeInEditor(page, " More typing.");
      const draft = await until(
        async () => {
          const found = await localDraft(page, row.id);
          return found?.content.includes("More typing.") ? found : null;
        },
        "the typed text in the local draft",
        2000,
      );
      assert.equal(draft.updatedAt, row.updated_at, "the draft keeps the version it was written on");
      await sleep(QUIET_MS);
      assert.equal(sent.length, 1, "no autosave after a 409");
      assert.equal(fake.blog(row.id).content, "<p>Claude wrote this.</p>");
      assert.equal(fake.blog(row.id).is_published, true);
      await ctx.shot("nothing-sent-after-the-notice");
    },
  },

  {
    name: "editor-live-conflict",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "live-conflict", { is_published: true });
      const sent = await openEditor(ctx, row);
      await button(page, "Unpublish").waitFor();

      const elsewhere = fake.updateBlog(row.id, { content: "<p>Claude edited the live post.</p>" });

      await typeInEditor(page, " Typed over a live post.");
      await button(page, "Save").click();
      await noticeOf(page).waitFor();
      await ctx.shot("live-post-conflict-notice");

      assert.equal(sent.length, 1);
      assert.equal(sent[0].body.expected_updated_at, row.updated_at);
      const after = fake.blog(row.id);
      assert.equal(after.content, "<p>Claude edited the live post.</p>");
      assert.equal(after.is_published, true);
      assert.equal(after.updated_at, elsewhere.updated_at);

      await typeInEditor(page, " More typing.");
      await until(
        async () => (await localDraft(page, row.id))?.content.includes("More typing."),
        "the typed text in the local draft",
        2000,
      );
      await sleep(QUIET_MS);
      assert.equal(sent.length, 1);
      assert.equal(fake.blog(row.id).content, "<p>Claude edited the live post.</p>");
    },
  },

  {
    name: "editor-leave-conflict",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const row = seedPost(fake, "leave-conflict");
      const sent = await openEditor(ctx, row);
      fake.updateBlog(row.id, { content: "<p>Claude wrote this.</p>" });

      // The 409 comes from the save button, so the notice is up at once.
      await typeInEditor(page, " Typed in the old tab.");
      await button(page, "Save Draft").click();
      await noticeOf(page).waitFor();
      assert.equal(sent.length, 1);

      // A click on a link to /admin (the back arrow of the header) asks about
      // leaving, since the server is behind.
      await page.locator('a[href="/admin"]:has(svg.lucide-arrow-left)').click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Rời khỏi trang?").waitFor();
      await ctx.shot("leave-dialog-with-the-notice-up");

      // "Save and leave" ends in a 409 again: the dialog closes and the page stays.
      await dialog.getByRole("button", { name: "Lưu nháp rồi thoát" }).click();
      await dialog.waitFor({ state: "hidden" });
      await noticeOf(page).waitFor();
      assert.equal(new URL(page.url()).pathname, `/admin/edit/${row.id}`, "the tab must stay on the editor");
      assert.equal(sent.length, 2, "save and leave made its one attempt");
      assert.equal(fake.blog(row.id).content, "<p>Claude wrote this.</p>");
      await ctx.shot("stayed-on-the-page-with-the-notice");
      assert.equal(page.url(), `${baseUrl}/admin/edit/${row.id}`);
    },
  },

  {
    name: "editor-reload-keeps-text",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "reload-keeps-text");
      await openEditor(ctx, row);
      // Every browser prompt is taken and counted: the reload must not raise one.
      const prompts = [];
      page.on("dialog", (dialog) => {
        prompts.push(dialog.type());
        void dialog.accept();
      });
      fake.updateBlog(row.id, { content: "<p>Claude wrote this.</p>" });

      await typeInEditor(page, " Typed before the reload.");
      await button(page, "Save Draft").click();
      await noticeOf(page).waitFor();
      await ctx.shot("notice-before-the-reload");

      await button(page, "Tải lại trang").click();
      // The banner appears only on the new page, so this waits for the reload.
      const banner = page.getByText("Bản trên server mới hơn bản nháp này.");
      await banner.waitFor();
      await page.locator(".ProseMirror", { hasText: "Claude wrote this." }).waitFor();
      assert.deepEqual(prompts, [], "the reload button must not bring up the browser's leave prompt");
      assert.equal(await noticeOf(page).count(), 0);
      await ctx.shot("banner-offers-the-typed-text");

      // The typed text is offered, not applied: the editor holds the server text.
      assert.equal(await page.locator(".ProseMirror", { hasText: "Typed before the reload." }).count(), 0);
      assert.equal(fake.blog(row.id).content, "<p>Claude wrote this.</p>");
    },
  },

  {
    name: "editor-restore-waits",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "restore-waits");
      const sent = await openEditor(ctx, row);
      const elsewhere = fake.updateBlog(row.id, { content: "<p>Claude wrote this.</p>" });

      await typeInEditor(page, " Typed in the old tab.");
      await button(page, "Save Draft").click();
      await noticeOf(page).waitFor();
      await button(page, "Tải lại trang").click();
      await page.getByText("Bản trên server mới hơn bản nháp này.").waitFor();
      // The page object goes on collecting across the reload. The one save that
      // got the 409 is all it holds; what counts from here is what comes after.
      assert.equal(sent.length, 1);

      await button(page, "Khôi phục").click();
      await page.locator(".ProseMirror", { hasText: "Typed in the old tab." }).waitFor();
      const waiting = page.getByText("chờ bấm Lưu", { exact: true });
      await waiting.waitFor();
      await ctx.shot("restored-text-waits-for-the-save-button");
      const sentAtRestore = sent.length;

      // Nothing is sent for longer than the autosave delay, while the status still says it waits.
      await sleep(QUIET_MS);
      assert.equal(sent.length, sentAtRestore, "restored text must not be sent by autosave");
      assert.equal(await waiting.count(), 1);
      assert.equal(fake.blog(row.id).content, "<p>Claude wrote this.</p>");

      // Typing more changes nothing about that.
      await typeInEditor(page, " And more.");
      await sleep(QUIET_MS);
      assert.equal(sent.length, sentAtRestore, "typing after the restore must not be sent by autosave");

      // The save button then writes it, with the version the reload brought.
      await button(page, "Save Draft").click();
      await until(() => fake.blog(row.id).content.includes("Typed in the old tab."), "the save button after the restore");
      assert.equal(sent.length, sentAtRestore + 1);
      assert.equal(sent[sentAtRestore].body.expected_updated_at, elsewhere.updated_at);
      assert.ok(fake.blog(row.id).content.includes("And more."));
      await waiting.waitFor({ state: "detached" });
      await ctx.shot("the-save-button-wrote-the-restored-text");
    },
  },

  {
    name: "editor-publish-then-type",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seedPost(fake, "publish-then-type", { content: "<p>Draft text.</p>" });
      const sent = await openEditor(ctx, row);

      await typeInEditor(page, " Words that were reviewed.");
      await button(page, "Publish").click();
      await until(() => fake.blog(row.id).is_published === true, "the post to be published");
      assert.equal(sent.length, 1);
      assert.equal(sent[0].body.is_published, true);
      const published = fake.blog(row.id);
      assert.ok(published.content.includes("Words that were reviewed."));

      // The tab now acts as it does for a live post.
      await button(page, "Unpublish").waitFor();
      await button(page, "Save").waitFor();
      assert.equal(await button(page, "Publish").count(), 0, "a published post has no Publish button");
      assert.equal(await button(page, "Save Draft").count(), 0);

      // Typing for longer than the autosave delay writes nothing to the server.
      await typeInEditor(page, " Unreviewed words one.");
      await sleep(QUIET_MS);
      await typeInEditor(page, " Unreviewed words two.");
      await sleep(QUIET_MS);
      assert.equal(sent.length, 1, "no autosave to the server after Publish");
      const after = fake.blog(row.id);
      assert.equal(after.is_published, true, "the post must stay published");
      assert.equal(after.content, published.content, "the row keeps the text that was published");
      assert.equal(after.updated_at, published.updated_at);
      assert.ok(!after.content.includes("Unreviewed"));
      await button(page, "Unpublish").waitFor();
      await button(page, "Save").waitFor();
      await ctx.shot("published-post-keeps-its-text-while-typing");

      // The text is in the local draft, though.
      const draft = await localDraft(page, row.id);
      assert.ok(draft?.content.includes("Unreviewed words two."));
    },
  },

  {
    name: "list-keeps-content",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const row = seedPost(fake, "list-keeps-content", {
        content: "<p>The text that the list actions must leave alone.</p>",
        description: "A description",
        tags: "alpha, beta",
        is_published: true,
      });
      const before = fieldsOf(fake.blog(row.id));
      const unchanged = (what) => assert.deepEqual(fieldsOf(fake.blog(row.id)), before, `${what} changed the text of the post`);
      const select = () => page.getByRole("checkbox", { name: `Select ${row.title}` }).click();

      await ctx.login.asAdmin();
      await page.goto(`${baseUrl}/admin`);
      await select();
      await button(page, "Unpublish").click();
      await until(() => fake.blog(row.id).is_published === false, "the post to be unpublished");
      unchanged("unpublish");
      await ctx.shot("unpublished-from-the-list");

      await select();
      await button(page, "Publish").click();
      await until(() => fake.blog(row.id).is_published === true, "the post to be published");
      unchanged("publish");
      await ctx.shot("published-from-the-list");

      await select();
      await button(page, "Move to trash").click();
      await until(() => fake.blog(row.id).deleted_at !== null, "the post to be moved to the trash");
      unchanged("move to trash");
      await ctx.shot("moved-to-the-trash");

      await page.goto(`${baseUrl}/admin?view=trash`);
      await select();
      // Two buttons are named "Restore" in the trash: the icon of each row (its title)
      // and the text button of the bar over the selection. This is the bar's.
      await button(page, "Restore").filter({ hasText: "Restore" }).click();
      await until(() => fake.blog(row.id).deleted_at === null, "the post to be restored");
      unchanged("restore");
      assert.equal(fake.blog(row.id).is_published, true);
      await ctx.shot("restored-from-the-trash");
    },
  },
];
