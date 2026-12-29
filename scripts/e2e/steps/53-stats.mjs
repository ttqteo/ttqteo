// The views of the posts: a reader's visit is counted once, the admin's is not,
// and /admin/stats draws the numbers, for the admin only.
import assert from "node:assert/strict";
import { hydrated, shootLooks } from "../looks.mjs";

const BASELINE = "2026/12/01/e2e-baseline-post";
const CHAPTER = "e2e-chapter-caching";
const PAPER = "research/aamas2027-findings";
const HOUR_MS = 3_600_000;

const counted = (page) =>
  page.waitForResponse((r) => r.url().endsWith("/api/views") && r.request().method() === "POST");

/** Half a year of made-up views that grow, with a quiet stretch and two busy days. */
function madeUpViews() {
  const rows = [{ slug: BASELINE, hour: "1970-01-01T00:00:00.000Z", source: "other", views: 7 }];
  const now = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const sources = ["search", "direct", "social", "site", "ai", "github"];
  for (let i = 0; i < 180 * 6; i += 1) {
    const day = Math.floor(i / 6);
    if (day > 40 && day < 48) continue;
    const views = Math.max(0, Math.round((180 - day) / 40 + 3 * Math.sin(i * 1.7) + (day === 9 || day === 20 ? 9 : 0)));
    if (views === 0) continue;
    const hour = new Date(now - (i * 4 + (i % 3)) * HOUR_MS).toISOString();
    rows.push({ slug: i % 3 === 0 ? CHAPTER : BASELINE, hour, source: sources[(i * i) % 6], views });
  }
  return rows;
}

export const steps = [
  {
    name: "views-are-counted",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;

      let answer = counted(page);
      await page.goto(`${baseUrl}/blog/${BASELINE}`);
      assert.equal((await answer).status(), 204);
      // The same post again, then a chapter: one view each.
      await page.reload();
      answer = counted(page);
      await page.goto(`${baseUrl}/series/system-design/${CHAPTER}`);
      await answer;
      assert.deepEqual(
        fake.postViews().map((v) => [v.slug, v.source, v.views]),
        [
          [BASELINE, "direct", 1],
          [CHAPTER, "site", 1],
        ],
      );

      await login.asAdmin();
      await page.evaluate(() => sessionStorage.clear());
      answer = counted(page);
      await page.goto(`${baseUrl}/blog/${BASELINE}`);
      assert.equal((await answer).status(), 204);
      assert.equal(fake.postViews().length, 2, "the admin's own visit is not counted");
    },
  },

  {
    name: "paper-views-are-counted",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      // The line of add_post_views.sql that lets the database take a paper's views.
      fake.seedViews([{ slug: PAPER, hour: "1970-01-01T00:00:00.000Z", source: "other", views: 0 }]);
      const answer = counted(page);
      await page.goto(`${baseUrl}/${PAPER}`);
      assert.equal((await answer).status(), 204);
      assert.deepEqual(
        fake.postViews().map((v) => [v.slug, v.source, v.views]),
        [
          [PAPER, "other", 0],
          [PAPER, "direct", 1],
        ],
      );

      await login.asAdmin();
      await page.goto(`${baseUrl}/admin/stats`);
      const row = page.getByRole("region", { name: "Top posts" }).getByRole("button", { name: /^Measuring What/ });
      await hydrated(row);
      await row.click();
      const link = page.getByRole("link", { name: "Open the post" });
      assert.equal(await link.getAttribute("href"), `/${PAPER}`);
      await ctx.shot("the paper in the stats");
    },
  },

  {
    name: "stats-page",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      fake.seedViews(madeUpViews());
      await login.asAdmin();
      await shootLooks(ctx, "stats", {
        path: "/admin/stats",
        async ready(p) {
          await p.getByRole("region", { name: "Top posts" }).getByRole("listitem").first().waitFor();
          const { width } = await p.getByRole("combobox", { name: "Post" }).boundingBox();
          assert.ok(width > 250, `the post picker is ${width} px wide, too narrow to read a title`);
        },
      });

      await page.goto(`${baseUrl}/admin/stats`);
      const year = page.getByRole("button", { name: "365 days" });
      await hydrated(year);
      await year.click();
      await page.getByRole("group", { name: "Views per day" }).hover({ position: { x: 420, y: 80 } });
      await ctx.shot("a year with the readout");

      await page.getByRole("button", { name: "7 days" }).click();
      await page.getByRole("region", { name: "Top posts" }).getByRole("button").first().click();
      await page.getByRole("link", { name: "Open the post" }).waitFor();
      await page.getByRole("group", { name: "Views per hour" }).hover();
      await ctx.shot("one post for a week");

      // The way in: from the toolbar, and on a narrow window from the posts list.
      for (const width of [1280, 1024, 768, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${baseUrl}/admin`);
        const link = page.getByRole("link", { name: "stats", exact: true }).filter({ visible: true });
        await link.waitFor();
        assert.equal(await link.count(), 1);
        if (width >= 768) {
          const task = await page.getByRole("link", { name: "task", exact: true }).first().boundingBox();
          const newBlog = await page.getByRole("link", { name: /new blog/ }).first().boundingBox();
          assert.ok(task.x + task.width <= newBlog.x, `the toolbar's links overlap at ${width} px`);
        }
        await ctx.shot(`the way in ${width}`);
      }
    },
  },

  {
    name: "views-in-the-post-list",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      const hour = new Date().toISOString();
      fake.seedViews([
        { slug: BASELINE, hour, source: "direct", views: 1200 },
        { slug: BASELINE, hour, source: "search", views: 34 },
        { slug: CHAPTER, hour, source: "direct", views: 5 },
      ]);
      await login.asAdmin();
      const cells = page.getByTestId("post-views");
      for (const width of [1280, 1024]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${baseUrl}/admin`);
        const header = page.getByRole("link", { name: "views", exact: true });
        await hydrated(header);
        await header.click();
        await page.waitForURL(/sort=views/);
        assert.deepEqual((await cells.allTextContents()).slice(0, 3), ["1,234", "5", "0"]);
        // The arrow sits beside the label, not on a line under it.
        const { height } = await header.boundingBox();
        assert.ok(height < 20, `the header is ${height} px high at ${width} px`);
        await ctx.shot(`post list by views ${width}`);
      }
      // Below that the title needs the width.
      for (const width of [768, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${baseUrl}/admin`);
        await page.getByRole("link", { name: "E2E baseline post" }).waitFor();
        assert.equal(await cells.first().isVisible(), false);
        await ctx.shot(`post list ${width}`);
      }
    },
  },

  {
    name: "stats-page-is-private",
    async run(ctx) {
      const { page, baseUrl, fake, login } = ctx;
      fake.seedViews([{ slug: BASELINE, hour: new Date().toISOString(), source: "direct", views: 4321 }]);
      for (const who of ["asNobody", "asOtherUser"]) {
        await login[who]();
        await page.goto(`${baseUrl}/admin/stats`);
        await page.waitForURL(`${baseUrl}/admin`);
        assert.ok(!(await page.content()).includes("4321"));
      }
      assert.equal(fake.requests({ prefix: "/rest/v1/rpc/post_view_report" }).length, 0);
    },
  },
];
