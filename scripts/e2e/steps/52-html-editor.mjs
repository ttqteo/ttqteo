// The writing page of an HTML post in /admin: the code box beside the preview,
// its saves, its images, and the phone's two tabs.
//
// The box draws only the lines on screen, so a step reads the whole text from
// the saved row or the clipboard. Exact text goes in by a paste: Enter would
// copy the indent of the line above.
import assert from "node:assert/strict";
import { assertTriesFailed, HOSTILE_PAGE, watchPostsApi } from "../hostile-page.mjs";
import { hydrated } from "../looks.mjs";

// The site keeps /blog/<slug> on disk for a --skip-build run.
const RUN = Date.now().toString(36);
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const AUTOSAVE_MS = 5000;
/** Long enough for an autosave to have gone out, had one been coming. */
const PAST_AUTOSAVE_MS = AUTOSAVE_MS + 2000;
/** A 1x1 GIF: a GIF is uploaded as it is, with no conversion to WebP. */
const GIF_BASE64 = "R0lGODlhAQABAIAAAP8AAP///ywAAAAAAQABAAACAkQBADs=";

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

/** A whole page around `body`. */
const htmlPage = (body, style = "") => `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0; font-family: 'Segoe UI', sans-serif; } ${style}</style>
</head>
<body>
${body}
</body>
</html>
`;

const BOARD_PAGE = htmlPage(
  `<main>
  <h1>Vòng hash nhất quán</h1>
  <p>Với <code>hash(key) % N</code>, đi từ 4 lên 5 shard
    làm khoảng 80% key đổi chỗ.</p>
  <button id="add">Thêm node D</button>
  <button id="drop">Bỏ node B</button>
</main>
<script>
  const nodes = [["A", 10], ["B", 25], ["C", 40],
                 ["A", 55], ["B", 70], ["C", 85]];
  const keys = [["user-42", 30], ["user-77", 60]];

  function ownerOf(hash) {
    const next = nodes.find(([, at]) => at >= hash);
    return (next ?? nodes[0])[0];
  }
</script>`,
  `body { background: #dbe6ec; color: #10222e; }
  main { padding: 56px; }
  h1 { font-size: 72px; line-height: 1.02; }`,
);

const LINK_PAGE = htmlPage(
  `<p style="margin: 24px"><a id="in-page" href="#part-2">To part 2</a></p>
<div style="height: 1600px"></div>
<h2 id="part-2" style="margin: 24px">Part 2</h2>
<div style="height: 1600px"></div>`,
);

const sourceOf = (marker) => htmlPage(`<p id="marker">${marker}</p>`);

function seed(fake, name, content, overrides = {}) {
  return fake.seedBlog({
    slug: `2026/12/28/e2e-editor-${name}-${RUN}`,
    title: `E2E editor ${name}`,
    content,
    format: "html",
    ...overrides,
  });
}

const codeBox = (page) => page.getByRole("textbox", { name: "Mã HTML", exact: true });
/**
 * A field of the header row. By role, which skips the hidden copy that React's
 * streaming keeps in the page for a moment. The label of the address also holds
 * its /blog/ prefix.
 */
const field = (page, name) => page.getByRole("textbox", { name, exact: name !== "Đường dẫn" });
const PREVIEW_FRAME = '[data-testid="preview-window"] iframe';
/** Looks the frame up on each use: every update of the preview is a new one. */
const preview = (page) => page.frameLocator(PREVIEW_FRAME);
const button = (page, name) => page.getByRole("button", { name, exact: true });
const toast = (page, text) => page.locator("[data-sonner-toast]", { hasText: text });
const pathOf = (page) => new URL(page.url()).pathname;
/** The lines on screen, as one text. */
const boxText = async (page) => (await page.locator(".cm-line").allTextContents()).join("\n");

async function openEditor(ctx, row) {
  await ctx.context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: ctx.baseUrl });
  await ctx.login.asAdmin();
  await ctx.page.goto(`${ctx.baseUrl}/admin/edit/${row.id}`);
  await codeBox(ctx.page).waitFor();
}

/** Puts `text` at the cursor the way a paste does, as one change. */
async function paste(page, text) {
  await page.evaluate((value) => navigator.clipboard.writeText(value), text);
  await page.keyboard.press("Control+v");
}

async function replaceAll(page, text) {
  await codeBox(page).focus();
  await page.keyboard.press("Control+a");
  await paste(page, text);
}

/** The requests that save the post `id`, from now on. */
function watchSaves(context, id) {
  const seen = [];
  context.on("request", (request) => {
    if (request.method() === "PUT" && new URL(request.url()).pathname === `/api/posts/${id}`) seen.push(request);
  });
  return seen;
}

/** A paste or a drop of one image file on the box. A drop goes to `point`. */
async function giveImage(page, kind, point) {
  await page.locator(".cm-content").evaluate(
    (node, { kind, point, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], "picture.gif", { type: "image/gif" }));
      const init = { bubbles: true, cancelable: true };
      const event =
        kind === "paste"
          ? new ClipboardEvent("paste", { ...init, clipboardData: data })
          : new DragEvent("drop", { ...init, dataTransfer: data, clientX: point.x, clientY: point.y });
      node.dispatchEvent(event);
    },
    { kind, point, base64: GIF_BASE64 },
  );
}

async function pickImage(page) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(page, "Chèn ảnh").click()]);
  await chooser.setFiles({ name: "picked.gif", mimeType: "image/gif", buffer: Buffer.from(GIF_BASE64, "base64") });
}

const imagesIn = (text) => text.match(/<img src="[^"]+" alt="">/g) ?? [];

export const steps = [
  {
    name: "html-editor-layout",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seed(fake, "layout", BOARD_PAGE, {
        title: "Vòng hash nhất quán",
        description: "Vì sao thêm một shard không cần chuyển gần hết dữ liệu.",
        tags: "system-design",
      });
      await page.setViewportSize(DESKTOP);

      for (const scheme of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme: scheme });
        await openEditor(ctx, row);
        await preview(page).getByRole("heading", { level: 1, name: "Vòng hash nhất quán" }).waitFor();
        await page.locator(".admin-toolbar").waitFor();
        assert.equal(
          await page.evaluate(() => document.documentElement.classList.contains("dark")),
          scheme === "dark",
        );

        const code = await page.locator(".cm-editor").boundingBox();
        const pane = await page.locator('[data-testid="preview-window"]').boundingBox();
        assert.ok(code.x + code.width <= pane.x + 1, `${scheme}: the code is left of the preview`);
        assert.ok(code.width > 500 && pane.width > 500, `${scheme}: two wide panes`);

        const bar = await page.locator('[data-testid="preview-window"] header').boundingBox();
        const frame = await page.locator(PREVIEW_FRAME).boundingBox();
        assert.ok(bar.y + bar.height <= frame.y + 1, `${scheme}: the bar is over the page`);

        await page.locator(".cm-lineNumbers .cm-gutterElement", { hasText: /^1$/ }).waitFor();

        const tops = [];
        for (const name of ["Tiêu đề", "Mô tả", "Đường dẫn", "Tag"]) {
          const box = await field(page, name).boundingBox();
          tops.push(box.y + box.height / 2);
        }
        assert.ok(Math.max(...tops) - Math.min(...tops) <= 2, `${scheme}: one row of fields, got ${tops}`);
        assert.equal(await page.getByRole("tab").count(), 0, `${scheme}: no tabs on a wide screen`);

        const scroll = await page.evaluate(() => {
          window.scrollTo(0, 100_000);
          const root = document.scrollingElement;
          return { height: root.scrollHeight, view: root.clientHeight, y: window.scrollY };
        });
        assert.ok(scroll.height <= scroll.view && scroll.y === 0, `${scheme}: the window scrolls, ${JSON.stringify(scroll)}`);
        await ctx.shot(`the writing page ${scheme}`);
      }
    },
  },

  {
    name: "html-editor-preview",
    async run(ctx) {
      const { page, context, baseUrl, fake } = ctx;
      const row = seed(fake, "preview", LINK_PAGE);
      await page.setViewportSize(DESKTOP);
      await openEditor(ctx, row);
      const inPage = preview(page).locator("#in-page");
      await inPage.waitFor();

      assert.equal(await preview(page).locator("body").evaluate(() => window.innerWidth), 1280);

      // The frame is scaled, so the click goes where the link is on screen.
      const frame = await page.locator(PREVIEW_FRAME).boundingBox();
      const link = await inPage.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      const scale = frame.width / 1280;
      await page.mouse.click(frame.x + link.x * scale, frame.y + link.y * scale);
      await until(
        () => preview(page).locator("body").evaluate(() => window.scrollY > 0),
        "the in-page link to scroll the preview",
      );
      const top = await preview(page).locator("#part-2").evaluate((node) => node.getBoundingClientRect().top);
      assert.ok(Math.abs(top) < 50, `the heading of the link is at ${top}`);
      assert.equal(pathOf(page), `/admin/edit/${row.id}`);
      await ctx.shot("an in-page link scrolled inside the preview");

      // A tab of its own: the link above added a history entry to the first one.
      const tab = await context.newPage();
      // A page to go Back to.
      await tab.goto(`${baseUrl}/admin`);
      await tab.goto(`${baseUrl}/admin/edit/${row.id}`);
      await codeBox(tab).waitFor();
      await preview(tab).locator("#in-page").waitFor();
      const entries = await tab.evaluate(() => history.length);

      for (let n = 1; n <= 5; n += 1) {
        await replaceAll(tab, sourceOf(`update ${n}`));
        await preview(tab).getByText(`update ${n}`, { exact: true }).waitFor();
        if (n === 1) {
          assert.equal(fake.blog(row.id).content, LINK_PAGE, "the preview changed before any save");
          await ctx.shot("typed text in the preview, not saved", { page: tab });
        }
      }
      assert.equal(await tab.evaluate(() => history.length), entries, "an update added a Back step");

      // Saved first, so that leaving asks nothing.
      await tab.keyboard.press("Control+s");
      await toast(tab, "Draft saved").waitFor();
      await tab.goBack();
      await until(() => pathOf(tab) === "/admin", "Back to leave the writing page");
      await ctx.shot("Back left the page after five updates", { page: tab });
    },
  },

  {
    name: "html-editor-preview-isolated",
    async run(ctx) {
      const { page, context, fake } = ctx;
      // A live post: its own saves are PUTs to /api/posts/<id>, and autosave
      // keeps the code in this browser.
      const row = seed(fake, "isolated", "", { is_published: true });
      const posts = watchPostsApi(context);
      await openEditor(ctx, row);
      assert.match(await page.evaluate(() => document.cookie), /sb-/, "the login is real");

      await codeBox(page).focus();
      await paste(page, HOSTILE_PAGE);
      await assertTriesFailed(preview(page));
      assert.equal(fake.blog(row.id).content, "", "the code was not saved");
      await ctx.shot("every try failed in the preview");
      await posts.assertNoLogin();
    },
  },

  {
    name: "html-editor-saves",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, context, baseUrl, fake } = ctx;

      // A draft saves itself, and the row holds the exact text.
      const draft = seed(fake, "draft", "<p>old</p>");
      const exact = "<!doctype html>\n<pre>\n\tone tab,  two spaces   \n</pre>\n<p>Tiếng Việt đủ dấu</p>\n";
      await openEditor(ctx, draft);
      await replaceAll(page, exact);
      await until(() => fake.blog(draft.id).content === exact, "the draft to save itself");
      await ctx.shot("the draft saved itself");

      // A live post saves itself only on this computer.
      const live = seed(fake, "live", sourceOf("The first text."), { is_published: true });
      const reader = await context.newPage();
      const show = async (text) => {
        await reader.goto(`${baseUrl}/blog/${live.slug}`);
        await reader.frameLocator(`iframe[title="${live.title}"]`).getByText(text, { exact: true }).waitFor();
      };
      // Read once before, so that the page is in the cache.
      await show("The first text.");
      await page.bringToFront();

      const saves = watchSaves(context, live.id);
      await openEditor(ctx, live);
      await replaceAll(page, sourceOf("The second text."));
      await page.waitForTimeout(PAST_AUTOSAVE_MS);
      assert.equal(saves.length, 0, "a live post was sent without a press of Save");
      assert.equal(fake.blog(live.id).content, sourceOf("The first text."));
      const local = await page.evaluate((key) => localStorage.getItem(key), `ttqteo:editor-draft:${live.id}`);
      assert.equal(JSON.parse(local).content, sourceOf("The second text."));
      await ctx.shot("a live post kept the text on this computer");

      await button(page, "Save").click();
      await until(() => fake.blog(live.id).content === sourceOf("The second text."), "the save");
      await toast(page, "Post published").waitFor();
      await show("The second text.");
      await ctx.shot("the public page shows the new text", { page: reader });
    },
  },

  {
    name: "html-editor-conflict",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, context, fake } = ctx;
      const row = seed(fake, "conflict", "<p>mine</p>");
      const saves = watchSaves(context, row.id);
      await openEditor(ctx, row);
      fake.updateBlog(row.id, { content: "<p>elsewhere</p>" });

      await replaceAll(page, "<p>typed here</p>");
      const notice = page.getByRole("alert").filter({ hasText: "Bài viết đã được sửa ở nơi khác" });
      await notice.waitFor();
      await ctx.shot("the post changed elsewhere");

      await codeBox(page).focus();
      await page.keyboard.press("Control+End");
      await paste(page, "<p>typed after</p>");
      await page.waitForTimeout(PAST_AUTOSAVE_MS);
      assert.equal(saves.length, 1, "nothing more is sent after the 409");
      assert.equal(fake.blog(row.id).content, "<p>elsewhere</p>");

      await notice.getByRole("button", { name: "Tải lại trang" }).click();
      const restore = button(page, "Khôi phục");
      await restore.waitFor();
      await codeBox(page).waitFor();
      await hydrated(restore);
      await ctx.shot("the banner offers the typed code");
      await restore.click();
      await until(
        async () => (await boxText(page)) === "<p>typed here</p><p>typed after</p>",
        "the typed code in the box",
      );
      assert.equal(fake.blog(row.id).content, "<p>elsewhere</p>");
      await ctx.shot("the typed code is back");
    },
  },

  {
    name: "html-editor-menu-and-leave",
    async run(ctx) {
      const { page, fake } = ctx;
      const content = "<!doctype html>\n<p>\tcopy me  </p>\n";
      const first = seed(fake, "menu", content);
      await openEditor(ctx, first);

      const openMenu = async () => {
        await button(page, "Thao tác khác").click();
        await page.getByRole("menu").waitFor();
      };
      const item = (name) => page.getByRole("menuitem", { name, exact: true });

      await openMenu();
      await item("Copy HTML").waitFor();
      await item("Chuyển vào thùng rác").waitFor();
      assert.equal(await item("Copy Markdown").count(), 0, "there is no Copy Markdown");
      // The menu fades in; the shot waits for the end of that.
      await page.getByRole("menu").evaluate((menu) => Promise.all(menu.getAnimations().map((a) => a.finished)));
      await ctx.shot("the open menu");

      await item("Copy HTML").click();
      await toast(page, "Đã copy HTML").waitFor();
      // Windows hands a line break of the clipboard back as CRLF.
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.equal(copied.replace(/\r\n/g, "\n"), content);
      await ctx.shot("the code is on the clipboard");

      await page.getByRole("menu").waitFor({ state: "detached" });
      await openMenu();
      await item("Chuyển vào thùng rác").click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Move to trash?", { exact: true }).waitFor();
      await ctx.shot("delete asks first");
      await dialog.getByRole("button", { name: "Move to Trash", exact: true }).click();
      await until(() => fake.blog(first.id).deleted_at !== null, "the post to be in the trash");
      await until(() => pathOf(page) === "/admin", "the list");

      const second = seed(fake, "leave", "<p>old</p>");
      await openEditor(ctx, second);
      await replaceAll(page, "<p>saved on the way out</p>");
      // Visible only: the hidden copy of React's streaming holds the arrow too.
      await page.locator('a[href="/admin"]:has(svg.lucide-arrow-left)').filter({ visible: true }).click();
      await dialog.getByText("Rời khỏi trang?", { exact: true }).waitFor();
      await ctx.shot("asks before leaving");
      await dialog.getByRole("button", { name: "Lưu nháp rồi thoát", exact: true }).click();
      await until(() => fake.blog(second.id).content === "<p>saved on the way out</p>", "the save");
      await until(() => pathOf(page) === "/admin", "the list");
      await ctx.shot("saved and left");
    },
  },

  {
    name: "html-editor-new",
    async run(ctx) {
      const { page, context, baseUrl, fake, login } = ctx;
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
      await login.asAdmin();
      await page.goto(`${baseUrl}/admin`);
      const trigger = button(page, "New");
      await hydrated(trigger);
      await trigger.click();
      await page.getByRole("menuitem", { name: "Bài HTML", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/admin/edit/new" && url.search === "?format=html");

      await codeBox(page).waitFor();
      await page.locator(".cm-placeholder", { hasText: "Dán cả trang HTML vào đây" }).waitFor();
      await ctx.shot("the empty box with its hint");

      const before = fake.blogs().length;
      await button(page, "Publish").click();
      await toast(page, "Chưa có mã HTML nên chưa đăng được.").waitFor();
      assert.equal(fake.blogs().length, before);
      await ctx.shot("publish is refused while the box is empty");

      const title = "E2E editor new page";
      await field(page, "Tiêu đề").fill(title);
      await codeBox(page).focus();
      await paste(page, BOARD_PAGE);
      await button(page, "Save Draft").click();
      const row = await until(() => fake.blogs().find((b) => b.title === title), "the new row");
      await until(() => pathOf(page) === `/admin/edit/${row.id}`, "the address of the new post");
      await codeBox(page).waitFor();
      assert.equal(fake.blogs().length, before + 1, "one row");
      assert.equal(row.format, "html");
      assert.equal(row.content, BOARD_PAGE);
      assert.equal(row.is_published, false);
      await ctx.shot("the new post is saved");
    },
  },

  {
    name: "html-editor-too-large",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, context, fake } = ctx;
      const row = seed(fake, "too-large", "<p>small</p>");
      const saves = watchSaves(context, row.id);
      await openEditor(ctx, row);

      const big = `<!doctype html>\n${`<!-- ${"x".repeat(1000)} -->\n`.repeat(2100)}`;
      const megabytes = (Math.ceil((Buffer.byteLength(big) / (1024 * 1024)) * 100) / 100).toFixed(2);
      await replaceAll(page, big);

      await page.getByText(`nặng ${megabytes} MB, quá 2 MB`, { exact: true }).waitFor();
      // The note shows as soon as the text is dirty, before autosave is due.
      await page.waitForTimeout(PAST_AUTOSAVE_MS);
      assert.equal(saves.length, 0, "autosave sent a page over the limit");
      assert.equal(fake.blog(row.id).content, "<p>small</p>");
      await ctx.shot("autosave says the size and does not send");

      await button(page, "Save Draft").click();
      await toast(page, `Trang HTML nặng ${megabytes} MB`).waitFor();
      assert.match(await toast(page, "Trang HTML nặng").innerText(), /nút ảnh/);
      assert.equal(saves.length, 0, "a page over the limit was sent");
      assert.equal(fake.blog(row.id).content, "<p>small</p>");
      await ctx.shot("the button says the size and does not send");
    },
  },

  {
    name: "html-editor-images",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seed(fake, "images", "<p>start</p>\n<p>end</p>");
      await openEditor(ctx, row);

      // Uploads wait until the step lets them go.
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const uploads = `${fake.url}/storage/v1/object/blog-images/**`;
      await page.route(uploads, async (route) => {
        await gate;
        await route.continue();
      });

      await codeBox(page).focus();
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("End");
      await giveImage(page, "paste");
      const pending = page.getByRole("img", { name: "Đang tải ảnh lên" });
      await pending.waitFor();
      await page.keyboard.press("Control+End");
      await page.keyboard.type(" typed after");
      // A save during the upload.
      await page.keyboard.press("Control+s");
      await until(() => fake.blog(row.id).content.endsWith("typed after"), "the save during the upload");
      assert.equal(fake.blog(row.id).content, "<p>start</p>\n<p>end</p> typed after");
      await ctx.shot("typing goes on while the image uploads");

      release();
      await pending.waitFor({ state: "detached" });
      await until(async () => imagesIn(await boxText(page)).length === 1, "the tag");
      const [tag] = imagesIn(await boxText(page));
      assert.equal(await boxText(page), `<p>start</p>${tag}\n<p>end</p> typed after`);
      const address = tag.match(/src="([^"]+)"/)[1];
      assert.equal((await page.request.get(address)).status(), 200, "the address is there");
      await ctx.shot("the tag is at the paste place");
      await page.unroute(uploads);

      await page.keyboard.press("Control+z");
      await until(async () => imagesIn(await boxText(page)).length === 0, "one undo to remove the tag");
      assert.equal(await boxText(page), "<p>start</p>\n<p>end</p> typed after");
      await ctx.shot("one undo removed the image");

      await pickImage(page);
      await until(async () => imagesIn(await boxText(page)).length === 1, "the tag of the picked image");
      await ctx.shot("the image button inserted a tag");

      const line = await page.locator(".cm-line").last().boundingBox();
      await giveImage(page, "drop", { x: line.x + 2, y: line.y + line.height / 2 });
      await until(async () => imagesIn(await boxText(page)).length === 2, "the tag of the dropped image");
      await ctx.shot("a dropped image inserted a tag");

      const before = await boxText(page);
      fake.failNextUpload();
      await pickImage(page);
      await toast(page, "the e2e fake failed this upload").waitFor();
      await pending.waitFor({ state: "detached" });
      assert.equal(await boxText(page), before, "a failed upload changes nothing");
      await ctx.shot("a failed upload shows a message");
    },
  },

  {
    name: "html-editor-new-image",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, context, baseUrl, fake, login } = ctx;
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
      await login.asAdmin();
      await page.goto(`${baseUrl}/admin/edit/new?format=html`);
      await codeBox(page).waitFor();

      // Uploads wait until the step lets them go.
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      await page.route(`${fake.url}/storage/v1/object/blog-images/**`, async (route) => {
        await gate;
        await route.continue();
      });

      const title = "E2E editor new image";
      const before = fake.blogs().length;
      await field(page, "Tiêu đề").fill(title);
      await codeBox(page).focus();
      await paste(page, "<p>words of the new post</p>");
      await giveImage(page, "paste");
      const pending = page.getByRole("img", { name: "Đang tải ảnh lên" });
      await pending.waitFor();

      const notice = toast(page, "Ảnh đang tải lên. Đợi tải xong rồi lưu.");
      await button(page, "Save Draft").click();
      await notice.waitFor();
      await sleep(1000);
      assert.equal(fake.blogs().length, before, "a save during the upload made a row");
      await ctx.shot("save during the upload is refused");
      await notice.waitFor({ state: "detached" });

      await page.locator('a[href="/admin"]:has(svg.lucide-arrow-left)').filter({ visible: true }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Rời khỏi trang?", { exact: true }).waitFor();
      await ctx.shot("leaving during the upload asks first");
      await dialog.getByRole("button", { name: "Lưu nháp rồi thoát", exact: true }).click();
      await notice.waitFor();
      await sleep(1000);
      assert.equal(await dialog.isVisible(), true, "the dialog stays open");
      assert.equal(pathOf(page), "/admin/edit/new", "the page stays");
      assert.equal(fake.blogs().length, before, "save and leave during the upload made a row");

      await dialog.getByRole("button", { name: "Ở lại", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      release();
      await pending.waitFor({ state: "detached" });
      await until(async () => imagesIn(await boxText(page)).length === 1, "the tag");
      const [tag] = imagesIn(await boxText(page));
      await button(page, "Save Draft").click();
      const row = await until(() => fake.blogs().find((b) => b.title === title), "the new row");
      assert.ok(row.content.includes("<p>words of the new post</p>"), row.content);
      assert.ok(row.content.includes(tag), row.content);
      await until(() => pathOf(page) === `/admin/edit/${row.id}`, "the address of the new post");
      await codeBox(page).waitFor();
      await until(async () => (await boxText(page)).includes(tag), "the tag in the box of the new address");
      await ctx.shot("saved with the image after the upload");
    },
  },

  {
    name: "html-editor-keyboard",
    async run(ctx) {
      const { page, fake } = ctx;
      const lines = Array.from({ length: 600 }, (_, i) => (i === 449 ? "<p>the needle</p>" : `<p>line ${i + 1}</p>`));
      const row = seed(fake, "keyboard", lines.join("\n"));
      await openEditor(ctx, row);
      const inBox = () => page.evaluate(() => !!document.activeElement?.closest(".cm-editor"));

      await codeBox(page).focus();
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Tab");
      await until(async () => (await page.locator(".cm-line").first().textContent()) === "  <p>line 1</p>", "Tab to indent");
      assert.ok(await inBox(), "Tab stays in the box");
      await ctx.shot("Tab indented the line");

      // Ctrl+S before autosave: only a press of it says "Draft saved".
      await page.keyboard.press("Control+s");
      await toast(page, "Draft saved").waitFor();
      assert.ok(fake.blog(row.id).content.startsWith("  <p>line 1</p>\n"));
      await ctx.shot("Ctrl+S saved the draft");

      await codeBox(page).focus();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Tab");
      assert.equal(await inBox(), false, "Escape then Tab leaves the box");
      await ctx.shot("Escape then Tab left the box");

      await codeBox(page).focus();
      await page.keyboard.press("Control+Home");
      const needle = page.locator(".cm-line", { hasText: "the needle" });
      assert.equal(await needle.count(), 0, "the line is not on screen");
      await page.keyboard.press("Control+f");
      // Typed, not filled: the panel takes its term on keyup, not on input.
      await page.locator('.cm-search input[name="search"]').focus();
      await page.keyboard.type("the needle");
      await page.keyboard.press("Enter");
      await needle.waitFor();
      await ctx.shot("the box found a line that was not on screen");
    },
  },

  {
    name: "html-editor-large-file",
    timeoutMs: 180_000,
    async run(ctx) {
      const { page, fake } = ctx;
      const content = Array.from({ length: 5000 }, (_, i) => `<p>line ${i + 1} of a long page</p>`).join("\n");
      const row = seed(fake, "large", content);
      await openEditor(ctx, row);
      await codeBox(page).focus();
      await page.keyboard.press("Control+End");
      await page.locator(".cm-lineNumbers .cm-gutterElement", { hasText: /^5000$/ }).waitFor();

      const typed = "typing in a file of five thousand lines";
      const started = Date.now();
      await page.keyboard.type(typed);
      await page.locator(".cm-line", { hasText: typed }).waitFor();
      const perKey = (Date.now() - started) / typed.length;
      assert.ok(perKey < 100, `typing takes ${perKey.toFixed(0)} ms a key`);
      await ctx.shot("typed at the end of 5000 lines");
    },
  },

  {
    name: "html-editor-phone",
    async run(ctx) {
      const { page, fake } = ctx;
      const row = seed(fake, "phone", sourceOf("On a phone."));
      await page.setViewportSize(PHONE);
      await openEditor(ctx, row);
      const tab = (name) => page.getByRole("tab", { name, exact: true });
      const frames = page.locator(PREVIEW_FRAME);

      await hydrated(tab("Viết"));
      assert.equal(await tab("Viết").getAttribute("aria-selected"), "true");
      await frames.waitFor({ state: "detached" });
      await codeBox(page).focus();
      await page.keyboard.press("Control+End");
      await page.keyboard.type("UNDOME");
      await until(async () => (await boxText(page)).includes("UNDOME"), "the typed text");
      await ctx.shot("the write tab");

      await tab("Xem trước").click();
      await preview(page).getByText("On a phone.", { exact: true }).waitFor();
      const width = await preview(page).locator("body").evaluate(() => window.innerWidth);
      assert.ok(Math.abs(width - PHONE.width) <= 1, `the page sees the real width, got ${width}`);
      assert.equal(await codeBox(page).isVisible(), false);
      await ctx.shot("the preview tab");

      await tab("Viết").click();
      await frames.waitFor({ state: "detached" });
      await codeBox(page).focus();
      await page.keyboard.press("Control+z");
      await until(async () => !(await boxText(page)).includes("UNDOME"), "undo after a visit to the preview");
      await ctx.shot("undo after the preview");
    },
  },
];
