// The post page: the blog post and the series chapter in the new style (a back
// link, a big light serif title, the description, one mono meta row, the body
// under a hairline, the contents rail), and the reader settings that still work.
//
// The page's loading skeleton has no step: both post routes are pre-rendered,
// so Next waits for the whole page before it answers a first visit and a
// browser never sees the skeleton. tests/components/reader-article-skeleton.test.tsx
// renders it instead.
import assert from "node:assert/strict";
import { hydrated, shootLooks } from "../looks.mjs";

const BASELINE = "/blog/2026/12/01/e2e-baseline-post";
const CHAPTER_CACHING = "/series/system-design/e2e-chapter-caching";
const CHAPTER_QUEUES = "/series/system-design/e2e-chapter-queues";
const MDX_POST = "/blog/2025_05_31";

const count = (locator) => locator.count();

export const steps = [
  {
    name: "post-page-blog",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "post-blog", {
        path: BASELINE,
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "E2E baseline post" }).waitFor();
          await p.getByText("Baseline body text.").first().waitFor();
        },
      });

      // shootLooks leaves the page at 390 px, so visit it again at 1280 px.
      await page.goto(`${baseUrl}${BASELINE}`);
      const article = page.locator("article");
      await article.getByRole("heading", { level: 1, name: "E2E baseline post" }).waitFor();

      // The description, then the meta row: the date, the read time, the tag.
      await article
        .getByText("A published post the fake holds from the build on.", { exact: true })
        .waitFor();
      await article.getByText("1 Dec 2026", { exact: true }).waitFor();
      await article.getByText("1 min read", { exact: true }).waitFor();
      assert.equal(
        await count(article.getByText(/^updated /)),
        0,
        "the baseline post was never updated, so its row has no updated item",
      );
      const tag = article.getByRole("link", { name: "#e2e", exact: true });
      await tag.waitFor();
      assert.equal(await tag.getAttribute("href"), "/tags/e2e", "the #e2e link goes to the tag page");

      // The author line and its avatar are gone, with the old Vietnamese label.
      assert.equal(await count(article.locator("img")), 0, "a post page has no avatar image");
      assert.equal(
        await count(article.locator('[class*="rounded-full"]')),
        0,
        "a post page has no avatar circle",
      );
      assert.equal(await count(page.getByText(/Xuất bản ngày|Cập nhật ngày/)), 0);

      // The contents rail: its label and the post's heading.
      const rail = page.locator(".blog-sidebar");
      await rail.getByText("contents", { exact: true }).waitFor();
      await rail.getByRole("link", { name: "Baseline heading" }).waitFor();

      // The way back is a mono `← blog` link to the list.
      const back = page.getByRole("link", { name: "← blog", exact: true });
      await back.waitFor();
      assert.equal(await back.getAttribute("href"), "/blog");
    },
  },

  {
    name: "post-page-chapter",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "post-chapter", {
        path: CHAPTER_CACHING,
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "E2E chapter: caching" }).waitFor();
        },
      });

      await page.goto(`${baseUrl}${CHAPTER_CACHING}`);
      const article = page.locator("article");
      await article.getByRole("heading", { level: 1, name: "E2E chapter: caching" }).waitFor();

      // The first chapter of the only section is 1.1; the row carries the date
      // of the last edit (two days after creation) and the read time.
      await article.getByText("chapter 1.1 · system design", { exact: true }).waitFor();
      await article.getByText("updated 22 Nov 2026", { exact: true }).waitFor();
      await article.getByText(/^\d+ min read$/).waitFor();
      await article
        .getByText("The first chapter of the fake series: why a cache helps and when it hurts.", {
          exact: true,
        })
        .waitFor();
      assert.equal(await count(article.getByText(/^updated /)), 1, "the row has one updated item");

      // The way back is the series hub, named in lowercase.
      const back = page.getByRole("link", { name: "← system design", exact: true });
      await back.waitFor();
      assert.equal(await back.getAttribute("href"), "/series/system-design");

      // The first chapter has no previous one; the next link leads on.
      assert.equal(await count(article.getByRole("link", { name: /^← E2E chapter/ })), 0);
      const next = article.getByRole("link", { name: "E2E chapter: queues →", exact: true });
      await next.waitFor();
      assert.equal(await next.getAttribute("href"), CHAPTER_QUEUES);
      await next.click();
      await page.waitForURL(`**${CHAPTER_QUEUES}`);
      await page
        .locator("article")
        .getByRole("heading", { level: 1, name: "E2E chapter: queues" })
        .waitFor();
      await page.getByText("chapter 1.2 · system design", { exact: true }).waitFor();
      await ctx.shot("next chapter");

      // And the second chapter links back to the first.
      const prev = page.locator("article").getByRole("link", {
        name: "← E2E chapter: caching",
        exact: true,
      });
      await prev.waitFor();
      assert.equal(await prev.getAttribute("href"), CHAPTER_CACHING);
    },
  },

  {
    name: "post-page-reader-settings",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      // The controls sit in the rail, which shows from 1024 px up.
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${baseUrl}${BASELINE}`);
      await page.getByRole("heading", { level: 1, name: "E2E baseline post" }).waitFor();

      const content = page.locator("[data-reader-content]");
      const bodyHeading = content.getByRole("heading", { level: 2, name: "Baseline heading" });
      await bodyHeading.waitFor();
      assert.match(
        (await content.getAttribute("class")) ?? "",
        /\bfont-serif\b/,
        "the reader starts on the serif font",
      );

      // The trigger is a mono `Aa`, with the same label as before.
      const trigger = page.getByRole("button", { name: "Reader settings" });
      await hydrated(trigger);
      assert.equal((await trigger.innerText()).trim(), "Aa");
      await trigger.click();
      await page.getByRole("menuitem", { name: "Sans (Inter)" }).click();
      await page.waitForFunction(() =>
        document.querySelector("[data-reader-content]")?.classList.contains("font-sans"),
      );

      // The body is now sans, and its headings stay serif at weight 400 like the title.
      const fonts = await page.evaluate(() => {
        const family = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
        return {
          title: family("article h1"),
          heading: family("[data-reader-content] h2"),
          headingWeight: getComputedStyle(document.querySelector("[data-reader-content] h2"))
            .fontWeight,
          paragraph: family("[data-reader-content] p"),
        };
      });
      assert.equal(
        fonts.heading,
        fonts.title,
        `a body heading must stay in the title's serif family, got ${fonts.heading} for ${fonts.title}`,
      );
      assert.notEqual(fonts.paragraph, fonts.title, "the body text must now be sans");
      assert.equal(fonts.headingWeight, "400", "a body heading is serif at weight 400");
      await ctx.shot("sans selected, the body heading stays serif");

      // The contents toggle sets html[data-toc-expanded] and narrows the rail.
      const toggle = page.getByRole("button", { name: "Toggle table of contents" });
      await hydrated(toggle);
      const railWidth = () =>
        page.evaluate(() => getComputedStyle(document.querySelector(".blog-sidebar")).width);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.tocExpanded), "1");

      await toggle.click();
      await page.waitForFunction(() => document.documentElement.dataset.tocExpanded === "0");
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector(".blog-sidebar")).width === "40px",
      );
      assert.equal(await railWidth(), "40px");
      assert.equal(await toggle.getAttribute("aria-pressed"), "false");
      await ctx.shot("contents off");

      await toggle.click();
      await page.waitForFunction(() => document.documentElement.dataset.tocExpanded === "1");
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector(".blog-sidebar")).width === "220px",
      );
      assert.equal(await railWidth(), "220px");
      assert.equal(await toggle.getAttribute("aria-pressed"), "true");
      await ctx.shot("contents on");
    },
  },

  {
    name: "post-page-mdx",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "post-mdx", {
        path: MDX_POST,
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "Áp lực thời đại AI" }).waitFor();
        },
      });

      await page.goto(`${baseUrl}${MDX_POST}`);
      const article = page.locator("article");
      const title = article.getByRole("heading", { level: 1, name: "Áp lực thời đại AI" });
      await title.waitFor();

      // The description, the date (a bare frontmatter date reads as that day), a
      // read time and the tag. The post declares no `updated`.
      await article.getByText("Suy nghĩ vu vơ về AI trong năm 2025", { exact: true }).waitFor();
      await article.getByText("31 May 2025", { exact: true }).waitFor();
      await article.getByText(/^\d+ min read$/).waitFor();
      assert.equal(await count(article.getByText(/^updated /)), 0);
      const tag = article.getByRole("link", { name: "#ai", exact: true });
      await tag.waitFor();
      assert.equal(await tag.getAttribute("href"), "/tags/ai");

      // The author line and its avatar, which the file's frontmatter still
      // carries, are not drawn.
      assert.equal(await count(page.getByText("Tran Tu Quang")), 0, "no author line");
      assert.equal(await count(page.locator('img[src*="avatars.githubusercontent"]')), 0);
      assert.equal(await count(article.locator('[class*="rounded-full"]')), 0, "no avatar circle");

      // The title is drawn in Newsreader, Vietnamese letters included. A
      // computed `font-family` would read the same with the fallback behind it,
      // so look at the font faces the page loaded: a Newsreader face whose
      // unicode range covers U+1EA0 (the vietnamese subset the layout asks
      // for) must be loaded, and the title must use that family.
      const titleFamily = await title.evaluate((node) => getComputedStyle(node).fontFamily);
      const faces = await page.evaluate(async () => {
        const covers = (range, codePoint) =>
          range.split(",").some((part) => {
            const match = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part.trim());
            if (!match) return false;
            const low = parseInt(match[1].replace(/\?/g, "0"), 16);
            const high = match[2] ? parseInt(match[2], 16) : parseInt(match[1].replace(/\?/g, "F"), 16);
            return codePoint >= low && codePoint <= high;
          });
        const newsreader = () =>
          [...document.fonts].filter((f) => /Newsreader/.test(f.family) && !/Fallback/.test(f.family));
        const summary = () => newsreader().map((f) => `${f.family} [${f.status}] ${f.unicodeRange}`);
        const deadline = Date.now() + 10_000;
        await document.fonts.ready;
        for (;;) {
          const hit = newsreader().find((f) => f.status === "loaded" && covers(f.unicodeRange, 0x1ea0));
          if (hit) return { ok: true, family: hit.family, summary: summary() };
          if (Date.now() > deadline) return { ok: false, family: null, summary: summary() };
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      });
      assert.ok(
        faces.ok,
        `no loaded Newsreader font face covers U+1EA0 (the vietnamese subset); the page holds: ${faces.summary.join(" | ") || "none"}`,
      );
      const unquote = (name) => name.trim().replace(/^["']|["']$/g, "");
      assert.equal(
        unquote(titleFamily.split(",")[0]),
        unquote(faces.family),
        `the title must be set in the Newsreader family that holds the vietnamese subset, got ${titleFamily}`,
      );
    },
  },
];
