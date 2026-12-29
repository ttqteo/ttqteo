// The like button: at the end of a normal post and in the site's bar over an
// HTML post. A like is kept by the browser, can be taken back, and is counted on
// /admin/stats only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { hydrated } from "../looks.mjs";

const RUN = Date.now().toString(36);
const BASELINE = "2026/12/01/e2e-baseline-post";
const CHAPTER = "e2e-chapter-caching";
const OLD = "1970-01-01T00:00:00.000Z";
const PHONE = { width: 390, height: 844 };

const heartOf = (page) => page.getByRole("button", { name: "Like this post" });
const pressed = (page, on) => page.locator(`button[aria-label="Like this post"][aria-pressed="${on}"]`).waitFor();

/** Clicks the heart and waits for the site's answer. */
async function click(page, status = 204) {
  await hydrated(heartOf(page));
  const answer = page.waitForResponse((r) => r.url().endsWith("/api/likes"));
  await heartOf(page).click();
  assert.equal((await answer).status(), status);
}

export const steps = [
  {
    name: "like-a-post",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      await page.goto(`${baseUrl}/blog/${BASELINE}`);
      await heartOf(page).scrollIntoViewIfNeeded();
      await ctx.shot("not liked");
      await click(page);
      await pressed(page, true);
      await ctx.shot("liked");
      assert.deepEqual(fake.postLikes().map((l) => l.slug), [BASELINE]);

      // Still on after a reload, and off on another post.
      await page.reload();
      await pressed(page, true);
      await page.goto(`${baseUrl}/series/system-design/${CHAPTER}`);
      await pressed(page, false);

      await page.goto(`${baseUrl}/blog/${BASELINE}`);
      await click(page);
      await pressed(page, false);
      assert.equal(fake.postLikes().length, 0, "the second click takes the like back");
    },
  },

  {
    name: "like-an-html-post",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      const slug = `2026/12/29/e2e-like-html-${RUN}`;
      fake.seedBlog({
        slug,
        title: "E2E like html",
        content: '<!doctype html><html><body style="background:#dbe6ec"><h1>A whole page</h1></body></html>',
        format: "html",
        is_published: true,
      });
      await page.goto(`${baseUrl}/blog/${slug}`);
      await page.locator(".site-navbar").getByRole("button", { name: "Like this post" }).waitFor();
      await click(page);
      await pressed(page, true);
      // The pointer is still on it, and on a touch screen that look stays.
      const background = await heartOf(page).evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.equal(background, "rgba(0, 0, 0, 0)", "nothing is drawn behind the heart, which has the brand color");
      await ctx.shot("html post liked");
      assert.deepEqual(fake.postLikes().map((l) => l.slug), [slug]);

      await page.setViewportSize(PHONE);
      const { width, height } = await heartOf(page).boundingBox();
      assert.ok(width >= 36 && height >= 36, `the heart is ${width} by ${height} px on a phone`);
      const { scrollWidth, clientWidth } = await page.evaluate(() => document.scrollingElement);
      assert.equal(scrollWidth, clientWidth, "the bar fits on a phone");
      await ctx.shot("html post liked phone");

      // The heart belongs to the post: the bar of the next page has none.
      await page.getByRole("link", { name: "ttqteo, home" }).click();
      await page.waitForURL(`${baseUrl}/`);
      assert.equal(await heartOf(page).count(), 0);
    },
  },

  {
    name: "like-that-was-not-saved",
    async run(ctx) {
      const { page, baseUrl, fake } = ctx;
      await page.route("**/api/likes", (route) => route.fulfill({ status: 502, body: "{}" }));
      await page.goto(`${baseUrl}/blog/${BASELINE}`);
      await click(page, 502);
      await page.getByText("That was not saved. Please try again.").waitFor();
      await pressed(page, false);
      assert.equal(fake.postLikes().length, 0);
    },
  },

  {
    name: "likes-on-the-stats-page",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const now = new Date().toISOString();
      const hour = `${now.slice(0, 13)}:00:00.000Z`;
      fake.seedViews([
        { slug: BASELINE, hour, source: "direct", views: 1240 },
        { slug: CHAPTER, hour, source: "search", views: 31 },
      ]);
      const likes = (slug, liked_at, n) => Array.from({ length: n }, () => ({ slug, id: randomUUID(), liked_at }));
      fake.seedLikes([...likes(BASELINE, OLD, 4), ...likes(BASELINE, now, 128), ...likes(CHAPTER, now, 2)]);
      await login.asAdmin();
      for (const width of [1280, 768, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`${baseUrl}/admin/stats`);
        await page.getByRole("region", { name: "Likes" }).getByText("130", { exact: true }).waitFor();
        await page.getByRole("region", { name: "Lifetime" }).getByText("134", { exact: true }).waitFor();
        await ctx.shot(`stats with likes ${width}`);
      }
      const rows = page.getByRole("region", { name: "Top posts" }).getByRole("listitem");
      assert.match(await rows.first().textContent(), /128 likes1,240 views$/);
      assert.match(await rows.nth(1).textContent(), /2 likes31 views$/);
    },
  },
];
