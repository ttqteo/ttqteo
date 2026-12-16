// The blog list and the tag pages. /blog is a static page whose list is a
// client component (the tag filter and the paging are React state over the URL),
// so the steps that press a control wait for it to hydrate first.
//
// What the build sees, because the fake Supabase holds it from the start and
// `next build` reads contents/blogs from disk: /blog lists 24 articles, the
// baseline post, the field note, the published MDX posts and the 18 archive
// posts of 2024. The baseline post is the newest, so it is featured, and the
// other 23 take two pages: 20 on the first, the rest (the oldest archive posts)
// on the second. The MDX posts are the owner's, so no step counts rows on page
// 2; it looks for the oldest archive post by name.
import assert from "node:assert/strict";
import { hydrated, shootLooks } from "../looks.mjs";

const BASELINE_TITLE = "E2E baseline post";
const BASELINE_HREF = "/blog/2026/12/01/e2e-baseline-post";
const FEATURED_NAME = `Latest post: ${BASELINE_TITLE}`;

const featuredLink = (page) => page.getByRole("link", { name: FEATURED_NAME, exact: true });
const yearHeading = (page, year) => page.getByRole("heading", { level: 2, name: String(year), exact: true });
const inYear = (page, year) => page.locator("section").filter({ has: yearHeading(page, year) });

/** At 390 px a page must not scroll sideways. */
async function assertNoSidewaysScroll(page, what) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  assert.ok(
    scrollWidth <= clientWidth,
    `${what} scrolls sideways at 390 px: the page is ${scrollWidth} px wide in a ${clientWidth} px window`,
  );
}

/** The search string of the page's URL: the filter and the paging write it with pushState. */
const waitForSearch = (page, search) =>
  page.waitForFunction((wanted) => window.location.search === wanted, search);

export const steps = [
  {
    name: "blog-list",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "blog", {
        path: "/blog",
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "Blog", exact: true }).waitFor();
          await featuredLink(p).waitFor();
        },
      });

      // The newest post opens the list: its label, its date, its read time and
      // the way in, all inside one link that goes to the post.
      const featured = featuredLink(page);
      assert.equal(await featured.getAttribute("href"), BASELINE_HREF, "the featured link goes to the post");
      await featured.getByText("latest", { exact: true }).waitFor();
      await featured.getByText("1 Dec 2026", { exact: true }).waitFor();
      await featured.getByText("1 min read", { exact: true }).waitFor();
      await featured.getByText("A published post the fake holds from the build on.", { exact: true }).waitFor();
      await featured.getByText("read →", { exact: true }).waitFor();

      // The count beside the title is the number of posts, the featured one included.
      const count = await page.locator(".page-frame header span").first().textContent();
      assert.match(count ?? "", /^\d+ posts$/, `the count beside the title reads "<n> posts", it reads "${count}"`);

      // The field note sits in the rows under the 2026 heading.
      await yearHeading(page, 2026).waitFor();
      await inYear(page, 2026).getByRole("link", { name: /E2E field note/ }).waitFor();

      // The featured post is not repeated below: its title shows once on the page.
      assert.equal(
        await page.getByText(BASELINE_TITLE, { exact: true }).count(),
        1,
        "the baseline post's title must show once: in the featured block, not again in the rows",
      );
      assert.equal(
        await page.locator("section li a", { hasText: BASELINE_TITLE }).count(),
        0,
        "no row repeats the featured post",
      );

      // A blog row is the date and the title and an arrow, as on the board:
      // no description line, no tag chip, no "updated" label.
      const row = inYear(page, 2026).getByRole("link", { name: /E2E field note/ });
      assert.equal(
        await row.textContent(),
        "25 Nov 2026E2E field note",
        "a blog row holds the date and the title and nothing else",
      );

      // An MDX post keeps the calendar day of its frontmatter date on any
      // machine: `2025-05-31` reads `31 May 2025`, not the day before it, which
      // is what a local-midnight timestamp gave east of UTC.
      const mdxRow = inYear(page, 2025).getByRole("link", { name: /Áp lực thời đại AI/ });
      assert.equal(
        await mdxRow.textContent(),
        "31 May 2025Áp lực thời đại AI",
        "the row of an MDX post dated 2025-05-31 reads 31 May 2025",
      );
    },
  },

  {
    name: "blog-tag-filter",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await page.goto(`${baseUrl}/blog`);
      const featured = featuredLink(page);
      await featured.waitFor();

      // The `e2e` tag is on the baseline post only. Choosing it hides the
      // featured block and writes the tag to the URL.
      const e2e = page.getByRole("button", { name: /^e2e \d+$/ });
      await hydrated(e2e);
      await e2e.click();
      await featured.waitFor({ state: "hidden" });
      await waitForSearch(page, "?tag=e2e");
      assert.equal(await e2e.getAttribute("aria-pressed"), "true", "the chosen tag is pressed");
      // The post is a row now, under its year.
      await inYear(page, 2026).getByRole("link", { name: new RegExp(BASELINE_TITLE) }).waitFor();
      await ctx.shot("blog filtered by e2e", { fullPage: true });

      // `all` clears the filter and the featured post comes back.
      const all = page.getByRole("button", { name: /^all \d+$/ });
      await hydrated(all);
      await all.click();
      await featured.waitFor();
      await waitForSearch(page, "");
      assert.equal(await all.getAttribute("aria-pressed"), "true", "`all` is pressed again");
      assert.equal(await e2e.getAttribute("aria-pressed"), "false", "the tag is not pressed any more");
      await ctx.shot("blog filter cleared", { fullPage: true });
    },
  },

  {
    name: "blog-empty-tag",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "blog empty tag", {
        path: "/blog?tag=nope",
        async ready(p) {
          await p.getByText("No posts tagged nope.", { exact: true }).waitFor();
        },
      });

      assert.equal(await featuredLink(page).count(), 0, "no post is featured while the filter is empty");
      assert.equal(
        await page.getByRole("link", { name: /^Latest post:/ }).count(),
        0,
        "no featured post shows under a tag nobody uses",
      );
    },
  },

  {
    name: "blog-paging",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await page.goto(`${baseUrl}/blog`);
      await featuredLink(page).waitFor();
      await page.getByText("1 / 2", { exact: true }).waitFor();

      const next = page.getByRole("link", { name: "next →", exact: true });
      await hydrated(next);
      await next.click();

      // Page 2 holds the oldest posts, the archive of 2024, and no featured post.
      await page.getByText("2 / 2", { exact: true }).waitFor();
      await waitForSearch(page, "?page=2");
      await yearHeading(page, 2024).waitFor();
      await inYear(page, 2024).getByRole("link", { name: /E2E archive post 01/ }).waitFor();
      assert.equal(await featuredLink(page).count(), 0, "the featured post shows on page 1 only");
      await ctx.shot("blog page 2 1280", { fullPage: true });

      await page.setViewportSize({ width: 390, height: 844 });
      try {
        await yearHeading(page, 2024).waitFor();
        await ctx.shot("blog page 2 390", { fullPage: true });
        await assertNoSidewaysScroll(page, "/blog page 2");
      } finally {
        await page.setViewportSize({ width: 1280, height: 800 });
      }

      // `← prev` brings page 1 and the featured post back.
      const prev = page.getByRole("link", { name: "← prev", exact: true });
      await hydrated(prev);
      await prev.click();
      await page.getByText("1 / 2", { exact: true }).waitFor();
      await featuredLink(page).waitFor();
      await waitForSearch(page, "");
      await ctx.shot("blog page 1 again", { fullPage: true });
    },
  },

  {
    name: "tags-index",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "tags", {
        path: "/tags",
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "Tags", exact: true }).waitFor();
          await p.locator('a[href="/tags/system-design"]').waitFor();
        },
      });

      // The series tag shows how many posts carry it, in the left column, and
      // the line `series` under its name.
      const series = page.locator('a[href="/tags/system-design"]');
      const meta = (await series.locator("span").first().textContent()) ?? "";
      assert.match(meta, /^\d+ posts$/, `the row's left column reads "<n> posts", it reads "${meta}"`);
      assert.ok(Number.parseInt(meta, 10) >= 3, `system-design has two chapters and a field note, the row says "${meta}"`);
      await series.getByText("system-design", { exact: true }).waitFor();
      await series.getByText("series", { exact: true }).waitFor();

      // A tag that is not a series has no such line, and one post reads `1 post`.
      const plain = page.locator('a[href="/tags/e2e"]');
      await plain.getByText("1 post", { exact: true }).waitFor();
      assert.equal(await plain.getByText("series", { exact: true }).count(), 0, "e2e is not a series");
    },
  },

  {
    name: "tag-page",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "tag system-design", {
        path: "/tags/system-design",
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "#system-design", exact: true }).waitFor();
        },
      });

      const back = page.getByRole("link", { name: "← all tags", exact: true });
      assert.equal(await back.getAttribute("href"), "/tags", "the way back goes to /tags");

      // The series comes first as one row: `series` in the left column, its
      // name, and its description as the second line.
      const series = page.locator('a[href="/series/system-design"]');
      await series.getByText("series", { exact: true }).waitFor();
      await series.getByText("System Design", { exact: true }).waitFor();
      await series
        .getByText("Notes and worked examples on designing systems", { exact: false })
        .waitFor();

      // Both chapters link to their canonical series URLs, not to /blog.
      const chapters = page.locator('a[href^="/series/system-design/"]');
      assert.deepEqual(
        (await chapters.evaluateAll((links) => links.map((a) => a.getAttribute("href")))).sort(),
        ["/series/system-design/e2e-chapter-caching", "/series/system-design/e2e-chapter-queues"],
      );
      await page.getByRole("link", { name: /E2E chapter: caching/ }).waitFor();
      await page.getByRole("link", { name: /E2E chapter: queues/ }).waitFor();

      // The field note carries the tag too and links into the blog.
      await page.locator('a[href="/blog/2026/11/25/e2e-field-note"]').waitFor();
    },
  },
];
