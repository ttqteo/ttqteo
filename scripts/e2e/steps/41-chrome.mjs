// The top bar and the footer of the public pages, which every page shares, and
// what they must leave alone: /admin, the editor, the admin toolbar and focus
// mode. The bar is a server component, so it is the browser that shows whether
// the current page is marked and whether the phone menu opens.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hydrated, shootLooks } from "../looks.mjs";

const { version } = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8"));

const PAGES = ["projects", "blog", "series", "lab", "research", "about"];
const SIGNATURE = `ttqteo v${version} · make it work, then make it right.`;
const GITHUB_URL = "https://github.com/ttqteo";
const EMAIL_URL = "mailto:ttuquang282@gmail.com";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * What focus mode listens for (components/contexts/focus-mode-context.tsx): a
 * `keydown` of `f` with Ctrl and Shift on `window`. The listener is added when
 * React has mounted the provider, so a press sent a moment too early is lost.
 * The class is set inside the handler, so one press is enough once it is
 * listening; this repeats the press only until `body` shows the wanted state
 * and never presses again after that.
 */
async function pressFocusShortcut(page, wantOn) {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const on = await page.evaluate(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "f", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }),
      );
      return document.body.classList.contains("focus-mode");
    });
    if (on === wantOn) return;
    if (Date.now() > deadline) {
      throw new Error(`the focus shortcut never ${wantOn ? "turned focus mode on" : "turned focus mode off"}`);
    }
    await sleep(150);
  }
}

const themeToggle = (page) => page.getByRole("button", { name: "Toggle theme", exact: true });
const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains("dark"));
const visible = (locator) => locator.waitFor({ state: "visible" });
const hidden = (locator) => locator.waitFor({ state: "hidden" });

/** A page that has the site bar and the footer: wait for both before looking. */
async function barAndFooter(page) {
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.locator(".site-navbar").waitFor();
  await page.locator(".site-footer").waitFor();
}

export const steps = [
  {
    name: "chrome-public-page",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "projects", { path: "/projects", ready: barAndFooter });

      // shootLooks leaves the colour scheme on the last look (dark).
      await page.emulateMedia({ colorScheme: "light" });
      await page.goto(`${baseUrl}/projects`);
      await barAndFooter(page);

      // The bar: six links in order, the current one marked and no other.
      const pages = page.getByRole("navigation", { name: "Pages", exact: true });
      assert.deepEqual(await pages.getByRole("link").allTextContents(), PAGES);
      const projects = pages.getByRole("link", { name: "projects", exact: true });
      assert.equal(await projects.getAttribute("aria-current"), "page", "the projects link marks the current page");
      assert.equal(await pages.locator("[aria-current]").count(), 1, "only the current page is marked");
      for (const name of PAGES.filter((n) => n !== "projects")) {
        const other = await pages.getByRole("link", { name, exact: true }).getAttribute("aria-current");
        assert.equal(other, null, `the ${name} link must not be marked on /projects`);
      }
      const logo = page.locator(".site-navbar").getByRole("link", { name: "ttqteo, home", exact: true });
      assert.equal(await logo.getAttribute("href"), "/", "the round logo links home");

      // The footer: the signature and the two links, each a finger tall.
      const footer = page.locator(".site-footer");
      await footer.getByText(SIGNATURE, { exact: true }).waitFor();
      const github = footer.getByRole("link", { name: "github", exact: true });
      const email = footer.getByRole("link", { name: "email", exact: true });
      assert.equal(await github.getAttribute("href"), GITHUB_URL);
      assert.equal(await email.getAttribute("href"), EMAIL_URL);
      for (const [name, link] of [
        ["github", github],
        ["email", email],
      ]) {
        const box = await link.boundingBox();
        assert.ok(box && box.height >= 44, `the ${name} link must be at least 44 px tall, it is ${box?.height}`);
      }

      // The toggle flips the theme: light before, dark after.
      assert.equal(await isDark(page), false, "the page starts light");
      const toggle = themeToggle(page);
      await hydrated(toggle);
      await toggle.click();
      await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
      assert.equal(await isDark(page), true, "the toggle turns the page dark");
      await ctx.shot("after toggling the theme");
    },
  },

  {
    name: "chrome-phone-menu",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${baseUrl}/projects`);
      await barAndFooter(page);

      // Below md the six links leave the bar and the menu opens a sheet.
      assert.ok(await page.getByRole("navigation", { name: "Pages", exact: true }).isHidden(), "the bar holds no links on a phone");
      const trigger = page.getByRole("button", { name: "menu", exact: true });
      await hydrated(trigger);
      await trigger.click();

      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const menu = dialog.getByRole("navigation", { name: "Menu", exact: true });
      const links = menu.getByRole("link");
      await links.first().waitFor();
      assert.deepEqual(await links.allTextContents(), PAGES);
      // The sheet slides in from the left: shoot it once it has stopped.
      await page.waitForFunction(() => {
        const sheet = document.querySelector('[role="dialog"]');
        return sheet !== null && sheet.getBoundingClientRect().left >= 0;
      });
      await ctx.shot("menu open");

      // A link takes you to its page and the sheet goes away.
      const blog = menu.getByRole("link", { name: "blog", exact: true });
      await hydrated(blog);
      await blog.click();
      await page.waitForURL(`${baseUrl}/blog`);
      await hidden(dialog);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await ctx.shot("the page after the menu link");
    },
  },

  {
    name: "chrome-admin",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const [baseline] = fake.baseline.blogs;
      const toolbar = page.locator(".admin-toolbar");
      const bar = page.locator(".site-navbar");
      const footer = page.locator(".site-footer");

      // /admin has its own toolbar and rail, and no site bar.
      await ctx.login.asAdmin();
      await page.goto(`${baseUrl}/admin`);
      await visible(toolbar);
      await visible(page.locator(".admin-side-rail"));
      await page.getByText(baseline.title).first().waitFor();
      await hidden(bar);
      await ctx.shot("admin list");

      // The editor of a post opens at /admin/edit/<id>, again with no site bar.
      await page.goto(`${baseUrl}/admin/edit/${baseline.id}`);
      await page.locator(".ProseMirror").waitFor();
      await visible(toolbar);
      await hidden(bar);
      assert.equal(new URL(page.url()).pathname, `/admin/edit/${baseline.id}`);
      await ctx.shot("editor");

      // A public page as the admin: the toolbar sits above the site bar, and
      // the footer is left out for the admin.
      await page.goto(`${baseUrl}/projects`);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await visible(toolbar);
      await visible(bar);
      await hidden(footer);
      const toolbarBox = await toolbar.boundingBox();
      const barBox = await bar.boundingBox();
      assert.ok(toolbarBox && barBox, "the toolbar and the site bar must both have a box");
      assert.ok(
        barBox.y >= toolbarBox.y + toolbarBox.height - 0.5,
        `the site bar (top ${barBox.y}) must sit below the admin toolbar (bottom ${toolbarBox.y + toolbarBox.height})`,
      );
      await ctx.shot("projects as the admin");

      // Focus mode hides the toolbar and the bar, and the shortcut brings them back.
      await hydrated(themeToggle(page));
      await pressFocusShortcut(page, true);
      await hidden(toolbar);
      await hidden(bar);
      assert.equal(await page.locator("body.focus-mode").count(), 1, "body must carry focus-mode");
      await ctx.shot("focus mode as the admin");

      await pressFocusShortcut(page, false);
      await visible(toolbar);
      await visible(bar);
      assert.equal(await page.locator("body.focus-mode").count(), 0, "body must lose focus-mode");

      // The same on a public page logged out, where the footer shows too.
      await ctx.login.asNobody();
      await page.goto(`${baseUrl}/projects`);
      await barAndFooter(page);
      await visible(bar);
      await visible(footer);
      await hydrated(themeToggle(page));
      await pressFocusShortcut(page, true);
      await hidden(bar);
      await hidden(footer);
      assert.equal(await page.locator("body.focus-mode").count(), 1, "body must carry focus-mode logged out");
      await ctx.shot("focus mode logged out");

      await pressFocusShortcut(page, false);
      await visible(bar);
      await visible(footer);
      assert.equal(await page.locator("body.focus-mode").count(), 0, "body must lose focus-mode logged out");
    },
  },
];
