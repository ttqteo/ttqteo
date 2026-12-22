// The detail page of a paper: the four looks in English and Vietnamese, the
// language switch over a reload, and the diagram and the outline by keyboard.
import assert from "node:assert/strict";
import { hydrated, shootLooks } from "../looks.mjs";

const PATH = "/research/aamas2027-findings";
const PAPER = /^Measuring What the LLM Adds/;
const title = (page) => page.getByRole("heading", { level: 1, name: PAPER });
const chapter = (page, name) => page.getByRole("heading", { level: 2, name });

export const steps = [
  {
    name: "paper-page",
    async run(ctx) {
      const { page, baseUrl } = ctx;
      const errors = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(e.message));

      // Both lists link the title to the page.
      for (const from of ["/", "/research"]) {
        await page.goto(`${baseUrl}${from}`);
        const link = page.getByRole("link", { name: PAPER });
        assert.equal(await link.getAttribute("href"), PATH, `${from} links to the paper`);
      }

      await shootLooks(ctx, "paper en", { path: PATH, ready: (p) => title(p).waitFor() });

      // The switch, and the choice after a reload.
      await page.goto(`${baseUrl}${PATH}`);
      const vi = page.getByRole("button", { name: /^VI/ });
      await hydrated(vi);
      await vi.click();
      await chapter(page, "1. Vấn đề").waitFor();
      await page.reload();
      await chapter(page, "1. Vấn đề").waitFor();
      await shootLooks(ctx, "paper vi", {
        path: PATH,
        async ready(p) {
          await title(p).waitFor();
          await chapter(p, "1. Vấn đề").waitFor();
        },
      });
      await page.getByRole("button", { name: /^EN/ }).click();
      await chapter(page, "1. The problem").waitFor();

      // The diagram by keyboard.
      const reflect = page.getByRole("button", { name: "REFLECT" });
      await reflect.focus();
      await page.keyboard.press("Enter");
      assert.equal(await reflect.getAttribute("aria-pressed"), "true", "Enter selects a step");
      await page.getByText(/^After a failure, pick another input/).waitFor();
      const outline = page.getByRole("navigation", { name: "On this page" });
      // Focus scrolled the page to the diagram, so its chapter is the current one.
      await outline.locator('a[href="#pipeline"][aria-current="location"]').waitFor();
      await page.waitForTimeout(300); // the colour transitions
      await ctx.shot("diagram reflect");

      // The outline by keyboard, wide: each chapter, the short last ones included.
      // The list only: above it the outline links the paper title once that is off screen.
      const links = outline.getByRole("listitem").getByRole("link");
      assert.equal(await links.count(), 7);
      for (const link of await links.all()) {
        await link.focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(150);
        assert.equal(await link.getAttribute("aria-current"), "location", "the chosen chapter is marked");
        const top = await page
          .locator(await link.getAttribute("href"))
          .evaluate((node) => node.getBoundingClientRect().top);
        assert.ok(top >= 40 && top < 800, `the chosen chapter is on screen, its top is at ${top}`);
      }
      await outline.getByRole("link", { name: PAPER }).waitFor();
      await ctx.shot("outline last chapter");
      // Scrolling marks the chapter being read.
      await page.mouse.move(700, 400);
      await page.mouse.wheel(0, -20_000);
      await outline.locator('a[href="#problem"][aria-current="location"]').waitFor();

      // The outline on a phone.
      await page.setViewportSize({ width: 390, height: 844 });
      const toggle = outline.getByRole("button");
      await toggle.focus();
      await page.keyboard.press("Enter");
      await ctx.shot("outline open 390");
      await page.keyboard.press("Escape");
      assert.equal(await toggle.getAttribute("aria-expanded"), "false", "Escape closes the outline");
      await page.keyboard.press("Enter");
      await outline.getByRole("link", { name: /Three LLM roles/ }).click();
      assert.equal(await toggle.getAttribute("aria-expanded"), "false", "a choice closes the outline");
      await page.waitForTimeout(150);
      await ctx.shot("roles 390");
      await page.setViewportSize({ width: 1280, height: 800 });

      // No sideways scroll on either side of the breakpoints.
      for (const width of [768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        assert.ok(over <= 0, `the page is ${over} px too wide at ${width} px`);
        await page.getByRole("button", { name: "PLAN", exact: true }).scrollIntoViewIfNeeded();
        await ctx.shot(`diagram ${width}`);
      }

      // The citation.
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
      await page.getByRole("button", { name: "Copy BibTeX" }).click();
      await page.getByText("Copied", { exact: true }).waitFor();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /^@inproceedings\{/);
      await ctx.shot("citation copied");

      assert.deepEqual(errors, [], "the page logs no errors");

      const missing = await page.goto(`${baseUrl}/research/no-such-paper`);
      assert.equal(missing?.status(), 404, "an unknown slug answers 404");
    },
  },
];
