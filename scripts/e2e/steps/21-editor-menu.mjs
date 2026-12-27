// The header of the editor in /admin: the menu behind the more actions button, and
// leaving with text the server does not have. Both are shared with the other
// writing pages, so this holds today's behavior of them.
//
// Texts that a step types are ASCII and unique to the step, so a row's HTML can
// be searched for them whatever markup the editor wraps them in.
import assert from "node:assert/strict";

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
    content: "<p>Original <strong>bold</strong> text.</p>",
    is_published: false,
    ...overrides,
  });
}

async function openEditor(ctx, row) {
  await ctx.login.asAdmin();
  await ctx.page.goto(`${ctx.baseUrl}/admin/edit/${row.id}`);
  await ctx.page.locator(".ProseMirror").waitFor();
}

async function typeInEditor(page, text) {
  await page.locator(".ProseMirror").click({ position: { x: 40, y: 20 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const pathOf = (page) => new URL(page.url()).pathname;
const backArrow = (page) => page.locator('a[href="/admin"]:has(svg.lucide-arrow-left)');
// Windows hands a line break of the clipboard back as CRLF.
const clipboard = async (page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
const openMenu = async (page) => {
  // A menu that is still closing hands the focus back to its button, which
  // would close the one opened by the next click.
  await page.getByRole("menu").waitFor({ state: "detached" });
  await button(page, "Thao tác khác").click();
  await page.getByRole("menu").waitFor();
};
const menuItem = (page, name) => page.getByRole("menuitem", { name, exact: true });

export const steps = [
  {
    name: "editor-menu",
    async run(ctx) {
      const { page, context, baseUrl, fake } = ctx;
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
      const row = seedPost(fake, "menu", { description: "A description" });
      await openEditor(ctx, row);

      await openMenu(page);
      for (const name of ["Copy Markdown", "Copy text", "Chuyển vào thùng rác"]) {
        await menuItem(page, name).waitFor();
      }
      await ctx.shot("the-open-menu");

      await menuItem(page, "Copy Markdown").click();
      await until(async () => (await clipboard(page)).includes("**bold**"), "the Markdown on the clipboard");
      assert.equal(await clipboard(page), "# E2E menu\n\nA description\n\nOriginal **bold** text.");
      await page.locator("[data-sonner-toast]", { hasText: "Đã copy Markdown" }).waitFor();
      await ctx.shot("markdown-copied");

      await openMenu(page);
      await menuItem(page, "Copy text").click();
      await until(async () => !(await clipboard(page)).includes("**"), "the plain text on the clipboard");
      assert.equal(await clipboard(page), "E2E menu\n\nA description\n\nOriginal bold text.");
      await page.locator("[data-sonner-toast]", { hasText: "Đã copy text" }).waitFor();
      await ctx.shot("text-copied");

      // Delete asks first; Cancel keeps the post.
      await openMenu(page);
      await menuItem(page, "Chuyển vào thùng rác").click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("Move to trash?", { exact: true }).waitFor();
      await ctx.shot("delete-asks-first");
      await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(fake.blog(row.id).deleted_at, null);
      assert.equal(pathOf(page), `/admin/edit/${row.id}`);
      await ctx.shot("cancel-kept-the-post");

      await openMenu(page);
      await menuItem(page, "Chuyển vào thùng rác").click();
      await dialog.getByRole("button", { name: "Move to Trash", exact: true }).click();
      await until(() => fake.blog(row.id).deleted_at !== null, "the post to be moved to the trash");
      await until(() => pathOf(page) === "/admin", "the list");
      await ctx.shot("in-the-trash-and-back-at-the-list");
    },
  },

  {
    name: "editor-leave",
    async run(ctx) {
      const { page, fake } = ctx;
      const dialog = page.getByRole("alertdialog");
      const askToLeave = async () => {
        await backArrow(page).click();
        await dialog.getByText("Rời khỏi trang?", { exact: true }).waitFor();
      };

      // Stay: the dialog closes and the text is still on screen.
      const first = seedPost(fake, "leave-stay");
      await openEditor(ctx, first);
      await typeInEditor(page, " Unsaved one.");
      await askToLeave();
      await ctx.shot("asks-before-leaving");
      await dialog.getByRole("button", { name: "Ở lại", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(pathOf(page), `/admin/edit/${first.id}`);
      await page.locator(".ProseMirror", { hasText: "Unsaved one." }).waitFor();
      await ctx.shot("stayed-with-the-text");

      // Leave without saving: the list, and nothing was written.
      await askToLeave();
      await dialog.getByRole("button", { name: "Thoát không lưu", exact: true }).click();
      await until(() => pathOf(page) === "/admin", "the list");
      assert.ok(!fake.blog(first.id).content.includes("Unsaved one."));
      await ctx.shot("left-without-saving");

      // Save and leave: the list, with the text on the server.
      const second = seedPost(fake, "leave-save");
      await openEditor(ctx, second);
      await typeInEditor(page, " Saved on the way out.");
      await askToLeave();
      await dialog.getByRole("button", { name: "Lưu nháp rồi thoát", exact: true }).click();
      await until(() => fake.blog(second.id).content.includes("Saved on the way out."), "the save");
      await until(() => pathOf(page) === "/admin", "the list");
      assert.equal(fake.blog(second.id).is_published, false);
      await button(page, "Thao tác khác").waitFor({ state: "detached" });
      await ctx.shot("saved-and-left");
    },
  },
];
