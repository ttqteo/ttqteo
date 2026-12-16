// About, lab, projects, research and the 404 page: the pages that take home's
// style without a list of posts. Each is shot in the four looks (wide and
// narrow, light and dark) and then checked for what the restyle could break.
// /about is the one with a structure of its own: it hides the shared footer and
// ends in home's contact scene at the full width of the window.
import assert from "node:assert/strict";
import { shootLooks } from "../looks.mjs";

const heading = (page, name, level = 1) => page.getByRole("heading", { level, name, exact: true });

// IndexTable sets the row as <span><span>[experiment]</span>mindmap renderer</span>
// inside one link, so an exact text match on the title never lands: the element's
// own text is "[experiment]mindmap renderer". The link's name holds the title.
const mindmapRow = (page) => page.getByRole("link", { name: /mindmap renderer/ });

export const steps = [
  {
    name: "about-page",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "about", {
        path: "/about",
        async ready(p) {
          await heading(p, "About").waitFor();
          await heading(p, "Say hello", 2).waitFor();
        },
      });

      // shootLooks puts the window back at 1280 x 800 but leaves the page on its
      // last visit (narrow, dark). Load it again to measure the wide one.
      await page.goto(`${baseUrl}/about`);
      await heading(page, "About").waitFor();
      await heading(page, "Say hello", 2).waitFor();

      // The page ends in its own contact scene, so the shared footer is hidden.
      assert.ok(await page.locator(".site-footer").isHidden(), "the site footer must be hidden on /about");

      // The scene steps out of the page frame: its box is as wide as the window,
      // not the frame's 1280 px at most, and it starts at the left edge.
      const scene = page.locator("footer#contact");
      const box = await scene.boundingBox();
      const windowWidth = await page.evaluate(() => document.documentElement.clientWidth);
      assert.ok(box, "the contact scene must have a box");
      assert.ok(
        Math.abs(box.width - windowWidth) <= 1 && Math.abs(box.x) <= 1,
        `the contact scene must span the window (${windowWidth} px), it is ${box.width} px wide at x ${box.x}`,
      );
      await page.getByRole("link", { name: "linkedin/ttqteo", exact: true }).waitFor();

      // The fade-in belongs to home's RevealRoot, so nothing here may wait on it.
      assert.equal(await page.locator(".reveal").count(), 0, "no element on /about may carry the reveal class");

      // Education and Skills are rows with a mono label on the left; the old
      // Contact list is gone.
      await heading(page, "Education", 2).waitFor();
      await page.getByText("2018–2022", { exact: true }).waitFor();
      await heading(page, "Skills", 2).waitFor();
      await page.getByText("security & access", { exact: true }).waitFor();
      assert.equal(await heading(page, "Contact", 2).count(), 0, "the Contact list must be gone");
    },
  },

  {
    name: "lab-page",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "lab", {
        path: "/lab",
        async ready(p) {
          await heading(p, "Lab & Research").waitFor();
          await mindmapRow(p).waitFor();
        },
      });

      await mindmapRow(page).waitFor();
      assert.equal(await mindmapRow(page).count(), 1, "the lab lists the mindmap renderer once");
    },
  },

  {
    name: "projects-and-research",
    async run(ctx) {
      const { page } = ctx;

      await shootLooks(ctx, "projects page", {
        path: "/projects",
        async ready(p) {
          await heading(p, "Projects").waitFor();
          await p.locator(".page-frame header span").first().waitFor();
        },
      });
      const count = await page.locator(".page-frame header span").first().textContent();
      assert.match(count ?? "", /^\d+ projects?$/, `the count beside the title reads "<n> projects", it reads "${count}"`);

      await shootLooks(ctx, "research", {
        path: "/research",
        async ready(p) {
          await heading(p, "Research").waitFor();
          await p.getByText(/^last updated /).waitFor();
        },
      });
      await heading(page, "In brief", 2).waitFor();
    },
  },

  {
    name: "not-found-page",
    async run(ctx) {
      const { page, baseUrl } = ctx;

      await shootLooks(ctx, "not found", {
        path: "/no-such-page",
        async ready(p) {
          await heading(p, "Not found").waitFor();
        },
      });

      // The status is a real 404, and the page is the whole answer: one h1, one
      // plain line, and the two ways out.
      const response = await page.goto(`${baseUrl}/no-such-page`);
      assert.equal(response?.status(), 404, "an unknown address must answer 404");
      await heading(page, "Not found").waitFor();
      assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1, "the 404 page has one h1");
      await page.getByText("There is no page at this address.", { exact: true }).waitFor();

      const home = page.getByRole("link", { name: "← home", exact: true });
      const blog = page.getByRole("link", { name: "blog →", exact: true });
      await home.waitFor();
      await blog.waitFor();
      assert.equal(await home.getAttribute("href"), "/", "← home goes to the home page");
      assert.equal(await blog.getAttribute("href"), "/blog", "blog → goes to the blog");

      // The shared footer stays: only /about swaps it for its own.
      await page.locator(".site-footer").waitFor();
    },
  },
];
