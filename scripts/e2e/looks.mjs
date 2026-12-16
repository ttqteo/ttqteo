// Helpers the visual steps share. Not under steps/, so the runner does not load
// this file as a step file.
//
//   import { shootLooks, hydrated } from "../looks.mjs";
//
// `shootLooks` is how a step shows a page in the four looks that matter: wide
// and narrow, light and dark. `hydrated` is what a step calls before it clicks
// a control that React owns.
import assert from "node:assert/strict";

const LOOKS = [
  { width: 1280, height: 800, scheme: "light" },
  { width: 1280, height: 800, scheme: "dark" },
  { width: 390, height: 844, scheme: "light" },
  { width: 390, height: 844, scheme: "dark" },
];

/**
 * Visits `path` once per look (1280 x 800 light, 1280 x 800 dark, 390 x 844
 * light, 390 x 844 dark), waits for `ready(page)` each time, and takes a
 * full-page shot named `<name> <width> <theme>`. At 390 px it throws when the
 * page scrolls sideways. The viewport is put back to 1280 x 800 at the end,
 * also when a look fails, so the rest of the step sees the size it started with.
 *
 * The theme is the browser's colour scheme, set before the visit: the site
 * follows the system theme when the visitor has not chosen one.
 */
export async function shootLooks(ctx, name, { path, ready }) {
  const { page, baseUrl } = ctx;
  try {
    for (const { width, height, scheme } of LOOKS) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`${baseUrl}${path}`);
      await ready(page);
      await ctx.shot(`${name} ${width} ${scheme}`, { fullPage: true });
      if (width <= 390) {
        const { scrollWidth, clientWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        assert.ok(
          scrollWidth <= clientWidth,
          `${path} scrolls sideways at ${width} px (${scheme}): the page is ${scrollWidth} px wide in a ${clientWidth} px window`,
        );
      }
    }
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
  }
}

/**
 * A press before React has hydrated a control is lost, so wait until the
 * element carries React's own mark of a hydrated node. Takes a Playwright
 * locator; every step that clicks a client control calls it first.
 */
export async function hydrated(locator) {
  await locator.waitFor();
  await locator.evaluate(
    (node) =>
      new Promise((resolve, reject) => {
        const deadline = Date.now() + 10_000;
        const check = () => {
          if (Object.keys(node).some((key) => key.startsWith("__reactProps$"))) return resolve();
          if (Date.now() > deadline) return reject(new Error("the element was never hydrated"));
          setTimeout(check, 50);
        };
        check();
      }),
  );
}
