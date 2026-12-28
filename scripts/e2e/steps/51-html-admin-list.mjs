// The post list in /admin with HTML posts in it: which rows carry the `HTML`
// mark, and the New button's menu. Each state is shot wide and narrow.
import assert from "node:assert/strict";
import { hydrated } from "../looks.mjs";

const SIZES = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

const PAGE = "<!doctype html><title>x</title><h1>A page</h1>";

/** The row of the list that holds `title`. */
const rowOf = (page, title) =>
  page.locator("div.grid").filter({ has: page.getByText(title, { exact: true }) });

async function checkMarks(ctx, view, { html, normal }) {
  const { page, baseUrl } = ctx;
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto(`${baseUrl}/admin${view === "trash" ? "?view=trash" : ""}`);
    const marked = rowOf(page, html).locator("[data-html-mark]");
    await marked.waitFor();
    assert.equal(await marked.textContent(), "HTML");
    await rowOf(page, normal).waitFor();
    assert.equal(await rowOf(page, normal).locator("[data-html-mark]").count(), 0, `"${normal}" must have no mark`);
    await ctx.shot(`${view} ${size.width}`);
  }
}

export const steps = [
  {
    name: "html-list-mark",
    async run(ctx) {
      const { fake, login } = ctx;
      const seed = (name, extra) =>
        fake.seedBlog({ slug: `e2e-list-${name}`, title: `E2E list ${name}`, ...extra });
      // The newest rows, so they are on the first page of the list.
      seed("normal", { content: "<p>Text.</p>" });
      seed("html", { content: PAGE, format: "html" });
      const deleted_at = new Date().toISOString();
      seed("trashed-normal", { content: "<p>Text.</p>", deleted_at });
      seed("trashed-html", { content: PAGE, format: "html", deleted_at });
      await login.asAdmin();

      await checkMarks(ctx, "all", { html: "E2E list html", normal: "E2E list normal" });
      await checkMarks(ctx, "trash", { html: "E2E list trashed-html", normal: "E2E list trashed-normal" });
    },
  },

  {
    name: "html-list-new-menu",
    async run(ctx) {
      const { page, baseUrl, login } = ctx;
      await login.asAdmin();
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await page.goto(`${baseUrl}/admin`);
        const trigger = page.getByRole("button", { name: "New", exact: true });
        await hydrated(trigger);
        await trigger.click();
        const items = [
          ["Bài thường", "/admin/edit/new"],
          ["Bài HTML", "/admin/edit/new?format=html"],
        ];
        for (const [name, href] of items) {
          const item = page.getByRole("menuitem", { name, exact: true });
          await item.waitFor();
          assert.equal(await item.getAttribute("href"), href, `"${name}" must lead to ${href}`);
        }
        await ctx.shot(`new menu ${size.width}`);
      }
    },
  },
];
