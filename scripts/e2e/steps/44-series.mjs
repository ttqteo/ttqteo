// The series in the new style: the section at the end of /blog (one Written row
// per series, the chapter count in the date column; /series redirects to it), a series hub (serif section headings, its
// chapters as rows numbered by section, then the field notes) and the hub of a
// series with no chapters. The fake holds two `system-design` chapters in one
// section and one field note tagged `system-design`; `java-core` has nothing.
import assert from "node:assert/strict";
import { shootLooks } from "../looks.mjs";

const HUB = "/series/system-design";
const EMPTY_HUB = "/series/java-core";
const CHAPTER_CACHING = "/series/system-design/e2e-chapter-caching";

const CACHING_DESCRIPTION = "The first chapter of the fake series: why a cache helps and when it hurts.";
const QUEUES_DESCRIPTION = "The second chapter of the fake series: how a queue evens out a burst.";

// Interface labels the page used to carry in Vietnamese. The subtitle of
// the section is page copy and keeps the word "chương", so this is only used on
// the hubs.
const OLD_LABELS = /sắp có|Chưa có|Bài viết kinh nghiệm/;

const count = (locator) => locator.count();
const row = (page, title) => page.locator("main li", { has: page.getByText(title, { exact: true }) });

export const steps = [
  {
    name: "series-index",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "series-index", {
        path: "/blog",
        async ready(p) {
          await p.getByRole("heading", { level: 2, name: "Series" }).waitFor();
          await p.getByText("System Design", { exact: true }).waitFor();
        },
      });

      await page.goto(`${baseUrl}/series`);
      await page.getByRole("heading", { level: 2, name: "Series" }).waitFor();
      assert.equal(new URL(page.url()).pathname, "/blog", "/series leads to /blog");

      // The date column holds the count of chapters, or `coming soon`.
      const systemDesign = row(page, "System Design");
      await systemDesign.getByText("2 chapters", { exact: true }).waitFor();
      // The series description is the row's second line.
      await systemDesign.getByText(/^Notes and worked examples on designing systems/).waitFor();
      assert.equal(
        await systemDesign.getByRole("link").getAttribute("href"),
        HUB,
        "the System Design row leads to its hub",
      );

      const javaCore = row(page, "Java Core");
      await javaCore.getByText("coming soon", { exact: true }).waitFor();
      assert.equal(await javaCore.getByRole("link").getAttribute("href"), EMPTY_HUB);

      assert.equal(await count(page.getByText(/sắp có/)), 0, "no Vietnamese label is left");
      assert.equal(await count(page.getByText(/\d+ chương/)), 0, "no Vietnamese count is left");
    },
  },

  {
    name: "series-hub",
    // The hub has `dynamicParams = false`; after an earlier step's write `next start` 404s it (see run.mjs).
    freshSite: true,
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "series-hub", {
        path: HUB,
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "System Design" }).waitFor();
          await p.getByRole("heading", { level: 2, name: "Field notes" }).waitFor();
        },
      });

      await page.goto(`${baseUrl}${HUB}`);
      const title = page.getByRole("heading", { level: 1, name: "System Design" });
      await title.waitFor();
      await page.getByText("2 chapters", { exact: true }).waitFor();
      await page.getByText(/^Notes and worked examples on designing systems/).waitFor();

      // The section is a serif heading, in the family of the page title.
      const concepts = page.getByRole("heading", { level: 2, name: "Core Concepts" });
      await concepts.waitFor();
      const families = await page.evaluate(() => {
        const family = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
        return { title: family("main h1"), section: family("main section h2") };
      });
      assert.equal(families.section, families.title, "a section heading is set in the serif of the title");

      // Its chapters are rows: the number in the date column, the title, the
      // description as the second line.
      const section = page.locator("main section", { has: concepts });
      const chapters = section.getByRole("listitem");
      assert.equal(await count(chapters), 2, "Core Concepts holds the two chapters");

      const caching = chapters.nth(0);
      await caching.getByText("1.1", { exact: true }).waitFor();
      await caching.getByText("E2E chapter: caching", { exact: true }).waitFor();
      await caching.getByText(CACHING_DESCRIPTION, { exact: true }).waitFor();
      assert.equal(await caching.getByRole("link").getAttribute("href"), CHAPTER_CACHING);

      const queues = chapters.nth(1);
      await queues.getByText("1.2", { exact: true }).waitFor();
      await queues.getByText("E2E chapter: queues", { exact: true }).waitFor();
      await queues.getByText(QUEUES_DESCRIPTION, { exact: true }).waitFor();

      assert.equal(await count(page.getByText("No chapters yet.")), 0, "a series with chapters has no empty line");

      // The field notes: the heading, the line under it, and the note as a row
      // dated like home's rows.
      const notesHeading = page.getByRole("heading", { level: 2, name: "Field notes" });
      await notesHeading.waitFor();
      const notes = page.locator("main section", { has: notesHeading });
      await notes.getByText("Related posts from the blog.", { exact: true }).waitFor();
      const note = notes.getByRole("listitem").filter({ hasText: "E2E field note" });
      await note.getByText("25 Nov 2026", { exact: true }).waitFor();
      assert.equal(
        await note.getByRole("link").getAttribute("href"),
        "/blog/2026/11/25/e2e-field-note",
        "the field note leads to its post",
      );

      assert.equal(await count(page.getByText(OLD_LABELS)), 0, "no Vietnamese label is left");

      // A chapter row leads to the chapter page.
      await caching.getByRole("link").click();
      await page.waitForURL(`**${CHAPTER_CACHING}`);
      await page
        .locator("article")
        .getByRole("heading", { level: 1, name: "E2E chapter: caching" })
        .waitFor();
    },
  },

  {
    name: "series-hub-empty",
    freshSite: true,
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "series-hub-empty", {
        path: EMPTY_HUB,
        async ready(p) {
          await p.getByRole("heading", { level: 1, name: "Java Core" }).waitFor();
          await p.getByText("No chapters yet.", { exact: true }).waitFor();
        },
      });

      await page.goto(`${baseUrl}${EMPTY_HUB}`);
      const title = page.getByRole("heading", { level: 1, name: "Java Core" });
      await title.waitFor();
      const empty = page.getByText("No chapters yet.", { exact: true });
      await empty.waitFor();

      // The line sits under the title, and there are no rows or sections.
      const titleBox = await title.boundingBox();
      const emptyBox = await empty.boundingBox();
      assert.ok(titleBox && emptyBox, "both the title and the empty line are laid out");
      assert.ok(
        emptyBox.y >= titleBox.y + titleBox.height,
        `the empty line (y ${emptyBox.y}) must be under the title (bottom ${titleBox.y + titleBox.height})`,
      );
      assert.equal(await count(page.locator("main li")), 0, "an empty series has no rows");
      assert.equal(await count(page.locator("main h2")), 0, "an empty series has no section headings");
      assert.equal(await count(page.getByText("0 chapters", { exact: true })), 1, "the count reads 0 chapters");
      assert.equal(await count(page.getByText(/Chưa có/)), 0, "no Vietnamese label is left");
    },
  },
];
